$ErrorActionPreference = 'Stop'
$env:RUNNER_TEMP = 'C:\Windows\Temp\StrideD3'

& "$PSScriptRoot\d3-check-vm.ps1"

Add-Type -AssemblyName System.Windows.Forms

$dialog = New-Object System.Windows.Forms.SaveFileDialog
$dialog.Title = 'Stride Plan diagnostic Save As'
$dialog.InitialDirectory = $env:RUNNER_TEMP
$dialog.FileName = 'diagnostic.zip'
$dialog.Filter = 'ZIP files (*.zip)|*.zip'
$dialog.OverwritePrompt = $true

$helper = @"
`$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition '
using System;
using System.Runtime.InteropServices;
public static class DialogProbe {
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hwnd);
}'
`$root = [System.Windows.Automation.AutomationElement]::RootElement
`$scope = [System.Windows.Automation.TreeScope]::Children
`$deadline = (Get-Date).AddSeconds(20)

do {
    foreach (`$window in `$root.FindAll(`$scope, [System.Windows.Automation.Condition]::TrueCondition)) {
        `$info = `$window.Current
        if (`$info.ProcessId -ne $PID -or
            `$info.Name -cne 'Stride Plan diagnostic Save As') { continue }

        `$handle = [IntPtr]`$info.NativeWindowHandle
        if (`$handle -eq [IntPtr]::Zero) { continue }

        [DialogProbe]::SetForegroundWindow(`$handle) | Out-Null
        Start-Sleep -Milliseconds 300

        if ([DialogProbe]::GetForegroundWindow() -eq `$handle) {
            Add-Type -AssemblyName System.Windows.Forms
            [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
            'Automatic confirmation sent'
            exit 0
        }
    }
    Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt `$deadline)

throw 'Could not activate synthetic dialog.'
"@

$encoded = [Convert]::ToBase64String(
    [Text.Encoding]::Unicode.GetBytes($helper)
)

$worker = Start-Process powershell.exe `
    -ArgumentList "-NoProfile -STA -EncodedCommand $encoded" `
    -WindowStyle Hidden `
    -RedirectStandardOutput "$env:RUNNER_TEMP\dialog-helper.log" `
    -RedirectStandardError "$env:RUNNER_TEMP\dialog-helper-error.log" `
    -PassThru

Write-Output "Opening synthetic Save dialog"

try {
    $result = $dialog.ShowDialog()
    Write-Output "Dialog result: $result"
    Write-Output "Selected filename: $($dialog.FileName)"
} finally {
    $dialog.Dispose()
}
$worker.WaitForExit(25000) | Out-Null
Get-Content "$env:RUNNER_TEMP\dialog-helper.log"
Get-Content "$env:RUNNER_TEMP\dialog-helper-error.log"