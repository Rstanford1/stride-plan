param(
    [Parameter(Mandatory = $true)][int] $AppProcessId,
    [Parameter(Mandatory = $true)][ValidateSet('Open','Save')][string] $Mode,
    [Parameter(Mandatory = $true)][string] $ArchivePath
)

$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ceq 'stride-virtualbox') {
    & "$PSScriptRoot\d3-check-vm.ps1"
} elseif ($env:CI -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') {
    throw 'Native dialog automation is restricted to the disposable hosted runner.'
}
$app = Get-Process -Id $AppProcessId -ErrorAction Stop
$expected = Join-Path $env:LOCALAPPDATA 'Stride Plan D3 I09 Acceptance\stride-plan-d3-i09-acceptance.exe'
if ($app.Path -ine $expected) { throw 'Unexpected application process.' }
$expectedArchive = Join-Path $env:RUNNER_TEMP 'd3-native-synthetic\portable-recovery.zip'
if ([IO.Path]::GetFullPath($ArchivePath) -ine $expectedArchive) {
    throw 'Unexpected synthetic archive location.'
}
if ((Test-Path -LiteralPath $ArchivePath) -ne ($Mode -eq 'Open')) {
    throw 'The synthetic file is in an unexpected state.'
}

Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class StrideAcceptanceFileDialog
{
    [StructLayout(LayoutKind.Sequential)]
    private struct GuiThreadInfo
    {
        public int Size;
        public int Flags;
        public IntPtr Active, Focus, Capture, MenuOwner, MoveSize, Caret;
        public int Left, Top, Right, Bottom;
    }

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError = true)] private static extern bool GetGUIThreadInfo(uint thread, ref GuiThreadInfo info);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] private static extern bool IsChild(IntPtr parent, IntPtr child);
    [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder value, int capacity);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder value, int capacity);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")]
    private static extern IntPtr SendNumber(IntPtr window, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode)]
    private static extern IntPtr ReadText(IntPtr window, uint message, IntPtr capacity, StringBuilder text, uint flags, uint timeout, out IntPtr result);

    [DllImport("user32.dll")]
    private static extern IntPtr GetDlgItem(IntPtr dialog, int id);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    private const uint BmClick = 0x00F5;

    public static void ClickConfirm(IntPtr dialog, IntPtr editor, uint processId, int editorId, string title, string path, string mode)
    {
        Verify(dialog, editor, processId, editorId, title, path);
        IntPtr button = GetDlgItem(dialog, 1);
        if (button == IntPtr.Zero)
            throw new InvalidOperationException("No native dialog confirmation control");
        uint owner;
        GetWindowThreadProcessId(button, out owner);
        var windowClass = new StringBuilder(64);
        GetClassName(button, windowClass, windowClass.Capacity);
        var caption = new StringBuilder(64);
        IntPtr result;
        if (owner != processId || !IsChild(dialog, button) || GetDlgCtrlID(button) != 1 ||
            !IsWindowEnabled(button) || !IsWindowVisible(button) ||
            !String.Equals(windowClass.ToString(), "Button", StringComparison.Ordinal) ||
            ReadText(button, WmGetText, new IntPtr(caption.Capacity), caption, BoundedSend, SendTimeoutMs, out result) == IntPtr.Zero ||
            !String.Equals(caption.ToString().Replace("&", ""), mode, StringComparison.Ordinal))
            throw new InvalidOperationException("Native dialog confirmation control identity mismatch");

        Verify(dialog, editor, processId, editorId, title, path);
        if (GetDlgItem(dialog, 1) != button || !PostMessage(button, BmClick, IntPtr.Zero, IntPtr.Zero))
            throw new InvalidOperationException("The verified Save control did not accept the click");
    }

    public static object ObserveConfirmButton(IntPtr dialog, uint processId, string mode)
    {
        IntPtr button = GetDlgItem(dialog, 1);
        if (button == IntPtr.Zero) return new { Found = false };
        uint owner;
        GetWindowThreadProcessId(button, out owner);
        var nativeClass = new StringBuilder(64);
        GetClassName(button, nativeClass, nativeClass.Capacity);
        var caption = new StringBuilder(64);
        IntPtr result;
        bool readCaption = ReadText(button, WmGetText, new IntPtr(caption.Capacity),
            caption, BoundedSend, SendTimeoutMs, out result) != IntPtr.Zero;
        return new {
            Found = true,
            Handle = button.ToInt64().ToString("X"),
            DialogChild = IsChild(dialog, button),
            SameProcess = owner == processId,
            Class = nativeClass.ToString(),
            Id = GetDlgCtrlID(button),
            Visible = IsWindowVisible(button),
            Enabled = IsWindowEnabled(button),
            CaptionRead = readCaption,
            CaptionMatchesMode = readCaption && String.Equals(caption.ToString().Replace("&", ""), mode, StringComparison.Ordinal)
        };
    }

    private const uint BoundedSend = 0x22; // SMTO_ABORTIFHUNG | SMTO_ERRORONEXIT
    private const uint SendTimeoutMs = 500;
    private const uint EmSetSel = 0x00B1;
    private const uint WmChar = 0x0102;
    private const uint WmGetText = 0x000D;

    public sealed class FocusObservation
    {
        public string DialogHandle { get; set; }
        public string EditorHandle { get; set; }
        public string ForegroundHandle { get; set; }
        public uint ForegroundProcess { get; set; }
        public bool ForegroundIsDialog { get; set; }
        public uint DialogThread { get; set; }
        public uint DialogProcess { get; set; }
        public bool GuiThreadQuerySucceeded { get; set; }
        public int? GuiThreadError { get; set; }
        public string ThreadActiveHandle { get; set; }
        public bool ThreadActiveIsDialog { get; set; }
        public string ThreadFocusHandle { get; set; }
        public bool ThreadFocusIsEditor { get; set; }
    }

    public static FocusObservation Observe(IntPtr dialog, IntPtr editor)
    {
        uint dialogProcess = 0, foregroundProcess = 0;
        uint dialogThread = dialog == IntPtr.Zero ? 0 : GetWindowThreadProcessId(dialog, out dialogProcess);
        IntPtr foreground = GetForegroundWindow();
        if (foreground != IntPtr.Zero) GetWindowThreadProcessId(foreground, out foregroundProcess);
        var gui = new GuiThreadInfo { Size = Marshal.SizeOf(typeof(GuiThreadInfo)) };
        bool queried = dialogThread != 0 && GetGUIThreadInfo(dialogThread, ref gui);
        int? error = !queried && dialogThread != 0 ? (int?)Marshal.GetLastWin32Error() : null;
        return new FocusObservation {
            DialogHandle = dialog.ToInt64().ToString("X"),
            EditorHandle = editor.ToInt64().ToString("X"),
            ForegroundHandle = foreground.ToInt64().ToString("X"),
            ForegroundProcess = foregroundProcess,
            ForegroundIsDialog = dialog != IntPtr.Zero && foreground == dialog,
            DialogThread = dialogThread,
            DialogProcess = dialogProcess,
            GuiThreadQuerySucceeded = queried,
            GuiThreadError = error,
            ThreadActiveHandle = queried ? gui.Active.ToInt64().ToString("X") : null,
            ThreadActiveIsDialog = queried && gui.Active == dialog,
            ThreadFocusHandle = queried ? gui.Focus.ToInt64().ToString("X") : null,
            ThreadFocusIsEditor = queried && editor != IntPtr.Zero && gui.Focus == editor
        };
    }

    public static string TargetIssue(IntPtr dialog, IntPtr editor, uint processId, int editorId, string title)
    {
        uint dialogProcess, editorProcess;
        if (dialog == IntPtr.Zero || editor == IntPtr.Zero) return "Missing native handle";
        uint thread = GetWindowThreadProcessId(dialog, out dialogProcess);
        if (thread == 0 || dialogProcess != processId ||
            GetWindowThreadProcessId(editor, out editorProcess) == 0 || editorProcess != processId)
            return "Native process mismatch";

        var windowTitle = new StringBuilder(128);
        GetWindowText(dialog, windowTitle, windowTitle.Capacity);
        if (!String.Equals(windowTitle.ToString(), title, StringComparison.Ordinal))
            return "Native title mismatch";

        var windowClass = new StringBuilder(32);
        GetClassName(editor, windowClass, windowClass.Capacity);
        if (!IsChild(dialog, editor) || GetDlgCtrlID(editor) != editorId ||
            !String.Equals(windowClass.ToString(), "Edit", StringComparison.Ordinal) ||
            !IsWindowVisible(editor) || !IsWindowEnabled(editor))
            return "Native edit identity mismatch (observed ID " + GetDlgCtrlID(editor) + ")";

        var gui = new GuiThreadInfo { Size = Marshal.SizeOf(typeof(GuiThreadInfo)) };
        if ((Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT") != "stride-virtualbox" &&
             GetForegroundWindow() != dialog) ||
            !GetGUIThreadInfo(thread, ref gui) || gui.Active != dialog)
            return "Expected dialog is not active";
        if (gui.Focus != editor) return "Expected editor lacks keyboard focus";
        return null;
    }

    private static void RequireTarget(IntPtr dialog, IntPtr editor, uint processId, int editorId, string title)
    {
        string issue = TargetIssue(dialog, editor, processId, editorId, title);
        if (issue != null) throw new InvalidOperationException(issue);
    }

    public static void Enter(IntPtr dialog, IntPtr editor, uint processId, int editorId, string title, string path)
    {
        RequireTarget(dialog, editor, processId, editorId, title);
        IntPtr result;
        if (SendNumber(editor, EmSetSel, IntPtr.Zero, new IntPtr(-1), BoundedSend, SendTimeoutMs, out result) == IntPtr.Zero)
            throw new InvalidOperationException("Selecting the filename failed");

        var elapsed = Stopwatch.StartNew();
        foreach (char character in path)
        {
            RequireTarget(dialog, editor, processId, editorId, title);
            if (elapsed.ElapsedMilliseconds >= 3000 ||
                SendNumber(editor, WmChar, new IntPtr(character), new IntPtr(1), BoundedSend, SendTimeoutMs, out result) == IntPtr.Zero)
                throw new InvalidOperationException("Entering the filename failed");
        }
        Verify(dialog, editor, processId, editorId, title, path);
    }

    public static void Verify(IntPtr dialog, IntPtr editor, uint processId, int editorId, string title, string path)
    {
        RequireTarget(dialog, editor, processId, editorId, title);
        var observed = new StringBuilder(path.Length + 2);
        IntPtr result;
        if (ReadText(editor, WmGetText, new IntPtr(observed.Capacity), observed, BoundedSend, SendTimeoutMs, out result) == IntPtr.Zero ||
            !String.Equals(observed.ToString(), path, StringComparison.Ordinal))
            throw new InvalidOperationException("The filename did not read back as the expected path");
        RequireTarget(dialog, editor, processId, editorId, title);
    }
}
"@

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$automation = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$process = [System.Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $AppProcessId)
$dialogType = [System.Windows.Automation.PropertyCondition]::new(
    $automation::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Window
)
$ownedWindow = [System.Windows.Automation.AndCondition]::new($process, $dialogType)
$titles = if ($Mode -eq 'Save') { @('Export portable backup', 'Save As') } else { @('Choose portable backup', 'Open') }
# Native identities observed on the verified disposable Windows runner.
$expectedEditorId = if ($Mode -eq 'Save') { 1001 } else { 1148 }
$deadline = [DateTime]::UtcNow.AddSeconds(25)
$sawWindow = $false
$sawExpectedTitle = $false
$filenameMatches = @()
$largestControlTree = 0
$nativeIssue = $null
$previousObservation = $null
do {
    $roots = $automation::RootElement.FindAll($scope::Children, $process)
    if ($roots.Count -gt 0) { $sawWindow = $true }
    $windows = foreach ($root in $roots) {
        $root
        $root.FindAll($scope::Descendants, $ownedWindow)
    }
    foreach ($window in $windows) {
        $info = $window.Current
        if ($info.IsOffscreen -or $info.Name -cnotin $titles) { continue }
        $sawExpectedTitle = $true
        $runtimeId = $window.GetRuntimeId() -join ':'
        if (-not $runtimeId) { continue }

        $controls = $window.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        $largestControlTree = [Math]::Max($largestControlTree, $controls.Count)
        $editors = @()
        $filenameMatches = @(foreach ($control in $controls) {
            $properties = $control.Current
            if ($properties.AutomationId -notin @('1001', '1148') -and $properties.Name -notmatch '^File\s*name\b') {
                continue
            }
            [ordered]@{
                AutomationId = $properties.AutomationId
                ControlType = $properties.ControlType.ProgrammaticName
                ClassName = $properties.ClassName
                Enabled = $properties.IsEnabled
                Offscreen = $properties.IsOffscreen
                HasNativeHandle = $properties.NativeWindowHandle -ne 0
                Patterns = @($control.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName })
            }
            if ($properties.AutomationId -ceq [string]$expectedEditorId -and $properties.ClassName -ceq 'Edit' -and
                $properties.IsEnabled -and -not $properties.IsOffscreen) {
                $editors += $properties.NativeWindowHandle
            }
        })
        if ($editors.Count -ne 1) {
            $nativeIssue = 'Expected one visible, enabled filename editor.'
            continue
        }

        $dialogHandle = [IntPtr]$info.NativeWindowHandle
        $editorHandle = [IntPtr]$editors[0]
        $observed = [StrideAcceptanceFileDialog]::Observe($dialogHandle, $editorHandle)
        $observation = $observed | ConvertTo-Json -Compress
        if ($observation -cne $previousObservation) {
            Write-Host "D3 native focus observation: $observation"
            $previousObservation = $observation
        }
        $nativeIssue = [StrideAcceptanceFileDialog]::TargetIssue(
            $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name
        )
        if ($nativeIssue -or
            ($env:RUNNER_ENVIRONMENT -cne 'stride-virtualbox' -and -not $observed.ForegroundIsDialog) -or
            -not $observed.GuiThreadQuerySucceeded -or
            -not $observed.ThreadActiveIsDialog -or -not $observed.ThreadFocusIsEditor) {
            continue
        }
        if (($window.GetRuntimeId() -join ':') -cne $runtimeId) {
            throw 'The verified dialog changed before filename entry.'
        }
        try {
            [StrideAcceptanceFileDialog]::Enter(
                $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name, $expectedArchive
            )
        } catch {
            throw "Native filename entry stopped: $($_.Exception.GetBaseException().Message). Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
        }
        if (($window.GetRuntimeId() -join ':') -cne $runtimeId -or
            [IntPtr]$window.Current.NativeWindowHandle -ne $dialogHandle) {
            throw 'The verified dialog changed before confirmation.'
        }
        if ((Test-Path -LiteralPath $expectedArchive) -ne ($Mode -eq 'Open')) {
            throw 'The synthetic archive changed state before the verified action.'
        }
        $button = [StrideAcceptanceFileDialog]::ObserveConfirmButton($dialogHandle, $AppProcessId, $Mode)
        Write-Host "D3 native $Mode control observation: $(ConvertTo-Json -InputObject $button -Compress)"
        [StrideAcceptanceFileDialog]::ClickConfirm(
            $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name, $expectedArchive, $Mode
        )
        Write-Host "D3 clicked the verified native $Mode control after exact filename readback."
        return
    }
    Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)
throw "The isolated $Mode dialog could not be automated. Process window seen: $sawWindow. Expected title seen: $sawExpectedTitle. Largest control tree: $largestControlTree. Native target issue: $nativeIssue. Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
