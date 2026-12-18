param(
    [Parameter(Mandatory = $true)][int] $AppProcessId,
    [Parameter(Mandatory = $true)][ValidateSet('Open','Save')][string] $Mode,
    [Parameter(Mandatory = $true)][string] $ArchivePath
)

$ErrorActionPreference = 'Stop'
if ($env:CI -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') {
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

if ($Mode -in @('Save', 'Open')) {
    Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class StrideAcceptanceSaveEditor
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
        if (GetForegroundWindow() != dialog || !GetGUIThreadInfo(thread, ref gui) || gui.Active != dialog)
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
}

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$automation = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$pattern = [System.Windows.Automation.ValuePattern]::Pattern
$editType = [System.Windows.Automation.ControlType]::Edit
$expectedEditorId = if ($Mode -eq 'Save') { 1001 } else { 1148 }
$invoke = [System.Windows.Automation.InvokePattern]::Pattern
$process = [System.Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $AppProcessId)
$title = if ($Mode -eq 'Save') { @('Export portable backup', 'Save As') } else { @('Choose portable backup', 'Open') }
$dialogType = [System.Windows.Automation.PropertyCondition]::new(
    $automation::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Window
)
$ownedWindow = [System.Windows.Automation.AndCondition]::new($process, $dialogType)
$deadline = [DateTime]::UtcNow.AddSeconds(25)
$sawWindow = $false
$sawCandidate = $false
$sawExpectedTitle = $false
$filenameMatches = @()
$enteredPattern = $null
$nativeIssue = $null
$previousObservation = $null
$dialogHandle = [IntPtr]::Zero
$editorHandle = [IntPtr]::Zero
$filenameEntered = $false
$selectedDialogId = $null
$confirmMatches = @()
$largestControlTree = 0
do {
    $roots = $automation::RootElement.FindAll($scope::Children, $process)
    if ($roots.Count -gt 0) { $sawWindow = $true }
    $windows = foreach ($root in $roots) {
        $root
        $root.FindAll($scope::Descendants, $ownedWindow)
    }
    foreach ($window in $windows) {
        $info = $window.Current
        if ($info.IsOffscreen -or ($info.Name -cnotin $title -and $info.ClassName -ne '#32770')) {
            continue
        }
        $sawCandidate = $true
        if ($info.Name -cnotin $title) { continue }
        $sawExpectedTitle = $true
        $runtimeId = $window.GetRuntimeId() -join ':'
        if (-not $runtimeId -or ($selectedDialogId -and $selectedDialogId -ne $runtimeId)) {
            continue
        }
        # The native dialog window is owned by the verified process. Windows
        # can expose its child automation nodes through a separate provider.
        $controls = $window.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        $largestControlTree = [Math]::Max($largestControlTree, $controls.Count)
        if (-not $filenameEntered) {
            $editable = @()
            $nativeEditors = @()
            $filenameMatches = @(foreach ($control in $controls) {
                $properties = $control.Current
                if ($properties.AutomationId -notin @('1001', '1148') -and $properties.Name -notmatch '^File\s*name\b') {
                    continue
                }
                $valuePattern = $null
                $hasValuePattern = $control.TryGetCurrentPattern($pattern, [ref]$valuePattern)
                $readOnly = if ($hasValuePattern) { $valuePattern.Current.IsReadOnly } else { $null }
                [ordered]@{
                    AutomationId = $properties.AutomationId
                    ControlType = $properties.ControlType.ProgrammaticName
                    ClassName = $properties.ClassName
                    NameMatches = $properties.Name -match '^File\s*name\b'
                    Enabled = $properties.IsEnabled
                    Offscreen = $properties.IsOffscreen
                    Patterns = @($control.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName })
                    ReadOnly = $readOnly
                    HasNativeHandle = $properties.NativeWindowHandle -ne 0
                }
                if ($properties.AutomationId -ceq [string]$expectedEditorId -and $properties.ClassName -ceq 'Edit' -and
                    $properties.IsEnabled -and -not $properties.IsOffscreen) {
                    $nativeEditors += $properties.NativeWindowHandle
                }
                if ($Mode -eq 'Open' -and $properties.IsEnabled -and $hasValuePattern -and -not $readOnly) {
                    $rank = if ($properties.ControlType -eq $editType) {
                        if ($properties.AutomationId -eq '1001') { 0 } else { 1 }
                    } else { 2 }
                    $editable += [pscustomobject]@{ Rank = $rank; Pattern = $valuePattern }
                }
            })
            if ($Mode -in @('Save', 'Open')) {
                if ($nativeEditors.Count -ne 1) {
                    $nativeIssue = 'Expected one visible, enabled filename editor.'
                    continue
                }
                $dialogHandle = [IntPtr]$info.NativeWindowHandle
                $editorHandle = [IntPtr]$nativeEditors[0]
                $observed = [StrideAcceptanceSaveEditor]::Observe($dialogHandle, $editorHandle)
                $observation = $observed | ConvertTo-Json -Compress
                if ($observation -cne $previousObservation) {
                    Write-Host "D3 hosted focus observation: $observation"
                    $previousObservation = $observation
                }
                $nativeIssue = [StrideAcceptanceSaveEditor]::TargetIssue(
                    $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name
                )
                if ($nativeIssue -or -not $observed.ForegroundIsDialog -or -not $observed.GuiThreadQuerySucceeded -or
                    -not $observed.ThreadActiveIsDialog -or -not $observed.ThreadFocusIsEditor) { continue }
                Write-Host 'D3 hosted focus and identity probe passed before input.'
                try {
                    [StrideAcceptanceSaveEditor]::Enter(
                        $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name, $expectedArchive
                    )
                } catch {
                    throw "Native filename entry stopped: $($_.Exception.GetBaseException().Message). Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
                }
            } else {
                $preferred = @($editable | Group-Object Rank | Sort-Object { [int]$_.Name } | Select-Object -First 1)
                if ($preferred.Count -ne 1 -or $preferred[0].Count -ne 1) { continue }
                $enteredPattern = $preferred[0].Group[0].Pattern
                if ($enteredPattern.Current.IsReadOnly) { continue }
                try {
                    $enteredPattern.SetValue($expectedArchive)
                } catch {
                    throw "The isolated filename could not be set. Failure: $($_.Exception.GetBaseException().GetType().Name). Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
                }
                if (-not [string]::Equals($enteredPattern.Current.Value, $expectedArchive, [StringComparison]::OrdinalIgnoreCase)) {
                    throw "The isolated filename did not read back as the expected path. Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
                }
            }
            $filenameEntered = $true
            $selectedDialogId = $runtimeId
            $controls = $window.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        }

        if ($Mode -in @('Save', 'Open')) {
            [StrideAcceptanceSaveEditor]::Verify(
                $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name, $expectedArchive
            )
            $button = [StrideAcceptanceSaveEditor]::ObserveConfirmButton($dialogHandle, $AppProcessId, $Mode)
            Write-Host "D3 native IDOK observation: $(ConvertTo-Json -InputObject $button -Compress)"
            $uiaCandidates = @(foreach ($control in $controls) {
                $properties = $control.Current
                if ($properties.AutomationId -ceq '1' -or $properties.Name.Trim('&') -ceq $Mode -or
                    $properties.ClassName -ceq 'Button') {
                    [ordered]@{
                        AutomationId = $properties.AutomationId
                        Class = $properties.ClassName
                        ControlType = $properties.ControlType.ProgrammaticName
                        NameMatchesMode = $properties.Name.Trim('&') -ceq $Mode
                        NativeHandle = '{0:X}' -f $properties.NativeWindowHandle
                        Enabled = $properties.IsEnabled
                        Offscreen = $properties.IsOffscreen
                        Patterns = @($control.GetSupportedPatterns() | ForEach-Object ProgrammaticName)
                    }
                }
            })
            Write-Host "D3 UI Automation confirmation observations: $(ConvertTo-Json -InputObject $uiaCandidates -Compress)"
            if ((Test-Path -LiteralPath $expectedArchive) -ne ($Mode -eq 'Open')) {
                throw 'The synthetic archive changed state before the verified action.'
            }
            [StrideAcceptanceSaveEditor]::ClickConfirm(
                $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name, $expectedArchive, $Mode
            )
            Write-Host "D3 clicked the verified native $Mode button after exact filename readback."
            return
        }

        $confirmButtons = @($controls | Where-Object {
            $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
            ($_.Current.AutomationId -eq '1' -or $_.Current.Name.Trim('&') -eq $Mode)
        })
        $confirmMatches = @($confirmButtons | ForEach-Object {
            [ordered]@{
                IdMatches = $_.Current.AutomationId -eq '1'
                NameMatches = $_.Current.Name.Trim('&') -eq $Mode
                Enabled = $_.Current.IsEnabled
                InvokeAvailable = $_.GetCurrentPropertyValue($automation::IsInvokePatternAvailableProperty) -eq $true
            }
        })
        if ($confirmButtons.Count -eq 1 -and $confirmMatches[0].Enabled -and $confirmMatches[0].InvokeAvailable) {
            if ($Mode -in @('Save', 'Open')) {
                try {
                    [StrideAcceptanceSaveEditor]::Verify(
                        $dialogHandle, $editorHandle, $AppProcessId, $expectedEditorId, $info.Name, $expectedArchive
                    )
                } catch {
                    throw "Native Save was not invoked: $($_.Exception.GetBaseException().Message). Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress). Confirm matches: $(ConvertTo-Json -InputObject $confirmMatches -Compress)."
                }
            } elseif (-not [string]::Equals($enteredPattern.Current.Value, $expectedArchive, [StringComparison]::OrdinalIgnoreCase)) {
                throw "The isolated filename changed before confirmation. Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
            }
            Write-Host 'D3 hosted filename readback matched the exact synthetic path before confirmation.'
            $confirmButtons[0].GetCurrentPattern($invoke).Invoke()
            return
        }
    }
    Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)
throw "The isolated ${Mode} dialog could not be automated. Process window visible to UI Automation: $sawWindow. Candidate dialog exposed: $sawCandidate. Expected title: $sawExpectedTitle. Largest control tree: $largestControlTree. Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress). Filename entered: $filenameEntered. Native target check: $nativeIssue. Confirm matches: $(ConvertTo-Json -InputObject $confirmMatches -Compress)."
