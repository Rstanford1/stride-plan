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

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$automation = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$pattern = [System.Windows.Automation.ValuePattern]::Pattern
$invoke = [System.Windows.Automation.InvokePattern]::Pattern
$process = [System.Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $AppProcessId)
$title = if ($Mode -eq 'Save') { @('Export portable backup', 'Save As') } else { @('Choose portable backup', 'Open') }
$deadline = [DateTime]::UtcNow.AddSeconds(25)
do {
    $window = $automation::RootElement.FindAll($scope::Children, $process) |
        Where-Object { $_.Current.Name -cin $title } |
        Select-Object -First 1
    if ($window) { break }
    Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)
if (-not $window) { throw "The isolated application did not open its $Mode dialog." }

$controls = $window.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$filename = $controls |
    Where-Object {
        $_.Current.IsEnabled -and -not $_.Current.IsOffscreen -and
        $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and
        ($_.Current.AutomationId -eq '1001' -or $_.Current.Name -like 'File name*')
    } |
    Select-Object -First 1
$accept = $controls |
    Where-Object {
        $_.Current.IsEnabled -and -not $_.Current.IsOffscreen -and
        $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
        ($_.Current.AutomationId -eq '1' -or $_.Current.Name -ceq $Mode)
    } |
    Select-Object -First 1
if (-not $filename -or -not $accept) { throw "The isolated $Mode dialog controls are unavailable." }
$filename.GetCurrentPattern($pattern).SetValue($ArchivePath)
$accept.GetCurrentPattern($invoke).Invoke()
