#requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Candidate,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$SourceCommit,
    [pscredential]$Credential,
    [switch]$PreflightOnly, [switch]$DialogDiagnostic, [switch]$FirstCandidate
)
$ErrorActionPreference = 'Stop'
$vm = '0f4f5ba1-7bc6-4626-afc5-f8372cb138fb'
$snapshot = 'ded23432-805e-4728-83c4-4d308940e745'
$vbox = "$env:ProgramFiles\Oracle\VirtualBox\VBoxManage.exe"
$root = Split-Path $PSScriptRoot
$guest = 'C:\Windows\Temp\StrideD3'
$archive = "$guest-$([guid]::NewGuid()).zip"
$out = New-Item -ItemType Directory -Path "$env:TEMP\StrideD3-$([guid]::NewGuid())"
$stage = "$out\stage"
$zip = "$out\payload.zip"
$log = "$out\run.log"
$result = [ordered]@{ sourceCommit=$SourceCommit; vm=$vm; snapshot=$snapshot; status='failed' }
Write-Host "Evidence directory $out"

function Invoke-VBox([string[]]$Arguments, [int]$Seconds=120) {
    $info = [Diagnostics.ProcessStartInfo]::new($vbox)
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $info.RedirectStandardError = $info.RedirectStandardInput = $true
    $info.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
    $auth = $Arguments[0] -eq 'guestcontrol'
    if ($auth) {
        $Arguments = $Arguments[0..2] + @("--username=$($Credential.UserName)", '--passwordfile=stdin') + $Arguments[3..($Arguments.Length-1)]
    }
    foreach ($arg in $Arguments) { $info.ArgumentList.Add($arg) }
    $p = [Diagnostics.Process]::Start($info)
    try {
        $stdout = $p.StandardOutput.ReadToEndAsync()
        $stderr = $p.StandardError.ReadToEndAsync()
        if ($auth) { $p.StandardInput.WriteLine($Credential.GetNetworkCredential().Password) }
        $p.StandardInput.Close()
        if (!$p.WaitForExit($Seconds * 1000)) {
            $p.Kill($true)
            throw "VBoxManage $($Arguments[0]) timed out after $Seconds seconds."
        }
        $message = $stdout.Result + $stderr.Result
        if ($p.ExitCode -ne 0) { throw "VBoxManage $($Arguments[0]) failed ($($p.ExitCode)). $message" }
        return $message
    } finally { $p.Dispose() }
}

function Invoke-Guest([string]$Phase, [string]$Command, [int]$Seconds) {
    $result.phase = $Phase
    Add-Content $log "$(Get-Date -Format o) Starting $Phase"
    # Avoid Guest Control's blocking stdout/stderr reads. Publish a unique
    # result atomically, so a process launch or a partial log cannot pass.
    $file = "C:\Windows\Temp\StrideD3-$([guid]::NewGuid())"
    $local = Join-Path $out "$Phase.log"
    $scriptText = @"
`$ErrorActionPreference = 'Stop'
`$ProgressPreference = 'SilentlyContinue'
try {
    & { $Command } *>&1 | Out-File '$file.tmp' -Encoding utf8
    Add-Content '$file.tmp' 'D3_COMMAND_OK' -Encoding utf8
} catch {
    Add-Content '$file.tmp' (`$_ | Out-String) -Encoding utf8
    Add-Content '$file.tmp' 'D3_COMMAND_FAILED' -Encoding utf8
}
Move-Item -LiteralPath '$file.tmp' -Destination '$file.done'
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($scriptText))
    Invoke-VBox @('guestcontrol',$vm,'start','--profile',
        '--exe=C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe',
        '--','-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-EncodedCommand',$encoded) 60 | Add-Content $log
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        Start-Sleep -Seconds 3
        try {
            Invoke-VBox @('guestcontrol',$vm,'copyfrom',"$file.done",$local) 30 | Out-Null
        } catch {
            $lastError = $_.Exception.Message
            continue
        }
        $output = Get-Content -LiteralPath $local -Raw
        Add-Content $log $output
        if (!$output -or $output -cnotmatch '(?m)^D3_COMMAND_OK\s*\z') {
            throw "$Phase failed or returned incomplete output. See $local"
        }
        return $output
    } while ($timer.Elapsed.TotalSeconds -lt $Seconds)
    try { Invoke-VBox @('guestcontrol',$vm,'copyfrom',"$file.tmp",$local) 30 | Out-Null } catch {}
    throw "$Phase did not publish a result within $Seconds seconds. Check guest startup and $local if present. Last copy error: $lastError"
}

function Send-Payload {
    $result.phase = 'transfer'
    Add-Content $log "Host $zip bytes=$($result.payloadBytes) SHA256=$($result.payloadSha256)"
    # --no-replace can skip the empty file created by copyto itself.
    # The per-run destination was checked for absence by the readiness probe.
    Invoke-VBox @('guestcontrol',$vm,'copyto',$zip,$archive) 180 | Add-Content $log
    return @"
if (!(Test-Path -LiteralPath '$archive' -PathType Leaf)) { throw 'Missing guest payload $archive' }
`$bytes = (Get-Item -LiteralPath '$archive').Length
`$hash = (Get-FileHash -LiteralPath '$archive' -Algorithm SHA256).Hash
Write-Output "Guest $archive bytes=`$bytes SHA256=`$hash"
if (`$bytes -ne $($result.payloadBytes) -or `$hash -cne '$($result.payloadSha256)') {
    throw 'Transfer mismatch. Compare host and guest sizes and SHA256 in run.log.'
}
"@
}

function New-Payload {
    New-Item -ItemType Directory -Path "$stage\scripts","$stage\src\test","$stage\d3-package","$stage\node_modules\@playwright" | Out-Null
    Copy-Item -LiteralPath $installer -Destination "$stage\candidate.exe"
    $m | ConvertTo-Json | Set-Content "$stage\d3-package\build-manifest.json"
    Copy-Item (Get-Command node.exe).Source "$stage\node.exe"
    Copy-Item "$root\package.json" $stage
    Copy-Item "$root\src\test\fit-fixture.ts" "$stage\src\test"
    foreach ($file in 'd3-check-vm.ps1','d3-vm-guest.ps1','d3-i09-packaged-smoke.mjs','d3-i09-daily-use.mjs','d3-choose-native-backup.ps1') {
        Copy-Item "$PSScriptRoot\$file" "$stage\scripts"
    }
    if ($FirstCandidate) {
        $fixtureDir = 'src\domain\__fixtures__\training-plan'
        New-Item -ItemType Directory -Path "$stage\$fixtureDir" | Out-Null
        Copy-Item -LiteralPath "$root\$fixtureDir\valid-1.2-40.json" "$stage\$fixtureDir"
    }
    # Resolve pnpm links, never copy the host workspace or user configuration.
    $modules = "$root\node_modules"
    foreach ($name in 'fit-file-parser','@playwright\test','playwright','playwright-core') {
        $dir = Get-Item "$modules\$name"
        if ($dir.LinkType) { $dir = $dir.ResolveLinkTarget($true) }
        Copy-Item -LiteralPath $dir.FullName -Destination "$stage\node_modules\$name" -Recurse
        if ($name -eq '@playwright\test') { $modules = $dir.Parent.Parent.FullName }
        if ($name -eq 'playwright') { $modules = $dir.Parent.FullName }
    }
    Push-Location $stage
    try {
        & .\node.exe --experimental-strip-types --input-type=module -e "import '@playwright/test'; import './src/test/fit-fixture.ts'; import {backup} from 'node:sqlite';"
        if ($LASTEXITCODE) { throw 'Check Node version and locked pnpm dependencies.' }
    } finally { Pop-Location }
    [IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip)
}

try {
    $m = Get-Content -Raw -LiteralPath (Join-Path $Candidate 'build-manifest.json') | ConvertFrom-Json
    foreach ($key in 'sourceCommit','identifier','productName','binaryName','credentialTarget','webviewProbe','binarySha256','installerName','installerSha256') {
        if ($m.$key -isnot [string]) { throw "Invalid D3 manifest field $key" }
    }
    if ($m.sourceCommit -cne $SourceCommit -or $m.identifier -cne 'com.strideplan.d3i09test' -or
        $m.productName -cne 'Stride Plan D3 I09 Acceptance' -or $m.binaryName -cne 'stride-plan-d3-i09-acceptance' -or
        $m.credentialTarget -cne 'com.strideplan.d3i09test/garmin-personal-api/v1' -or $m.webviewProbe -cne 'loopback-9228' -or
        $m.binarySha256 -cnotmatch '^[A-F0-9]{64}$' -or $m.installerName -notmatch '^[\w .()+-]+\.exe$') {
        throw 'Expected a matching isolated D3 build manifest.'
    }
    $installer = Join-Path $Candidate $m.installerName
    $result.installerHash = (Get-FileHash -LiteralPath $installer).Hash
    if ($result.installerHash -cne $m.installerSha256) { throw 'Candidate installer hash mismatch.' }
    if ($DialogDiagnostic) {
        New-Item -ItemType Directory -Path "$stage\scripts" | Out-Null
        foreach ($name in 'd3-check-vm.ps1','d3-dialog-diagnostic.ps1') {
            Copy-Item "$PSScriptRoot\$name" "$stage\scripts"
        }
        [IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip)
    } else {
        New-Payload
    }
    $result.payloadBytes = (Get-Item -LiteralPath $zip).Length
    $result.payloadSha256 = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
    if (!$PreflightOnly -and !$Credential) {
        $credentialPath = Join-Path $env:LOCALAPPDATA 'StridePlan\vm-credential.xml'
        if (Test-Path -LiteralPath $credentialPath) {
            $Credential = Import-Clixml -LiteralPath $credentialPath
            if ($Credential -isnot [pscredential] -or
                $Credential.UserName -ine 'StrideTestAdmin' -or
                !$Credential.Password.Length) {
                throw 'Invalid stored test VM credential.'
            }
            Write-Host 'Loaded dedicated VM credential.'
        } else {
            $Credential = Get-Credential -Message 'Disposable Education VM local account only'
        }
    }
    $state = (Invoke-VBox @('showvminfo',$vm,'--machinereadable')) -split '\r?\n'
    # Restore can replace current hardware settings. Inspect the saved ones too.
    $config = ($state -match '^CfgFile=')[0].Split('"')[1].Replace('\\','\')
    [xml]$xml = Get-Content -Raw -LiteralPath $config
    $base = $xml.SelectSingleNode("//*[local-name()='Snapshot' and @uuid='{$snapshot}']")
    if (!$base -or $base.stateFile -or $base.name -cne 'Clean-Windows-Baseline' -or
        $base.SelectSingleNode(".//*[local-name()='SharedFolder' or ((local-name()='Clipboard' or local-name()='DragAndDrop') and @mode!='Disabled')]")) {
        throw 'Expected an offline baseline without shared folders, clipboard or drag and drop.'
    }
    if ($state -cnotcontains 'name="StridePlan-Windows11-Education"' -or $state -notcontains 'VMState="poweroff"' -or
        $state -notcontains 'CurrentSnapshotName="Clean-Windows-Baseline"' -or $state -notcontains "CurrentSnapshotUUID=""$snapshot""" -or
        $state -notcontains 'clipboard="disabled"' -or $state -notcontains 'draganddrop="disabled"' -or $state -match '^SharedFolder') {
        throw 'Check dedicated VM name, power-off state, current baseline UUID and disabled sharing.'
    }
    if ($PreflightOnly) { $result.status='preflight-only'; return }
    if (!$Credential -or !$Credential.Password.Length -or $Credential.UserName -notmatch '^[\w .-]+$') { throw 'Supply a local guest username and nonempty password.' }
    Invoke-VBox @('snapshot',$vm,'restore',$snapshot) | Add-Content $log
    Invoke-VBox @('startvm',$vm,'--type','gui') | Add-Content $log
    $started = $true
    for ($i=0; $i -lt 36; $i++) {
        try {
            $ready = Invoke-VBox @('guestproperty','get',$vm,'/VirtualBox/GuestAdd/Version')
            if ($ready -match 'Value: \d') { break }
        } catch { $ready = '' }
        Start-Sleep 5
    }
    if ($ready -notmatch 'Value: \d') { throw 'Guest Additions unavailable after boot. Check VBoxService.' }
    $probe = $null
    for ($attempt = 1; $attempt -le 6; $attempt++) {
        try {
            $probe = Invoke-Guest readiness "if ((Test-Path '$guest') -or (Test-Path '$archive')) { throw 'Staging path occupied' }; 'GUEST_READY'" 120
            break
        } catch {
            if ($attempt -eq 6 -or
                $_.Exception.Message -notmatch 'Error starting guest session \(current status is: starting\)|guest execution service is not ready') {
                throw
            }
            Add-Content $log "Guest session not ready; retry $attempt of 5."
            Write-Host "Waiting for guest execution service..."
            Start-Sleep -Seconds 10
        }
    }
    if ($probe -notmatch 'GUEST_READY') { throw 'Check Guest Control login and profile access.' }
    $check = Send-Payload
    if ($DialogDiagnostic) {
        $run = "$check; Expand-Archive -LiteralPath '$archive' -DestinationPath '$guest'; & '$guest\scripts\d3-dialog-diagnostic.ps1'"
        $output = Invoke-Guest dialog-diagnostic $run 120
        Write-Host $output
        $result.status = 'diagnostic-completed'
        return
    }
    $run = "$check; Expand-Archive -LiteralPath '$archive' -DestinationPath '$guest'; & '$guest\scripts\d3-vm-guest.ps1'"
    if ($FirstCandidate) { $run = '$env:D3_FIRST_CANDIDATE = "true"; ' + $run }
    $output = Invoke-Guest package $run 600
    if ($output -notmatch '(?m)^D3_VM_SMOKE_OK\r?$') { throw 'Missing D3 completion marker. Inspect run.log.' }
    $result.status='smoke-passed'
} catch {
    Add-Content $log $_.Exception.Message
    throw
} finally {
    try {
        if ($started) { Invoke-VBox @('controlvm',$vm,'poweroff') | Add-Content $log }
    } finally {
        $result | ConvertTo-Json | Set-Content "$out\result.json"
        if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
        if (Test-Path $zip) { Remove-Item -LiteralPath $zip }
    }
}
