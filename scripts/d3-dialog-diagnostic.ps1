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

Write-Output "Opening synthetic Save dialog"

try {
    $result = $dialog.ShowDialog()
    Write-Output "Dialog result: $result"
    Write-Output "Selected filename: $($dialog.FileName)"
} finally {
    $dialog.Dispose()
}