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
$editType = [System.Windows.Automation.ControlType]::Edit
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
                }
                if ($properties.IsEnabled -and $hasValuePattern -and -not $readOnly) {
                    $rank = if ($properties.ControlType -eq $editType) {
                        if ($properties.AutomationId -eq '1001') { 0 } else { 1 }
                    } else { 2 }
                    $editable += [pscustomobject]@{ Rank = $rank; Pattern = $valuePattern }
                }
            })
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
            $filenameEntered = $true
            $selectedDialogId = $runtimeId
            $controls = $window.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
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
            if (-not [string]::Equals($enteredPattern.Current.Value, $expectedArchive, [StringComparison]::OrdinalIgnoreCase)) {
                throw "The isolated filename changed before confirmation. Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress)."
            }
            $confirmButtons[0].GetCurrentPattern($invoke).Invoke()
            return
        }
    }
    Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)
throw "The isolated ${Mode} dialog could not be automated. Process window visible to UI Automation: $sawWindow. Candidate dialog exposed: $sawCandidate. Expected title: $sawExpectedTitle. Largest control tree: $largestControlTree. Filename matches: $(ConvertTo-Json -InputObject $filenameMatches -Compress). Filename entered: $filenameEntered. Confirm matches: $(ConvertTo-Json -InputObject $confirmMatches -Compress)."
