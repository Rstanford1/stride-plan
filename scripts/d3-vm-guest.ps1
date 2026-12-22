$ErrorActionPreference = 'Stop'
$env:RUNNER_ENVIRONMENT = 'stride-virtualbox'
$env:RUNNER_TEMP = 'C:\Windows\Temp\StrideD3'
& "$PSScriptRoot\d3-check-vm.ps1"
Set-Location $env:RUNNER_TEMP
$m = Get-Content -Raw d3-package\build-manifest.json | ConvertFrom-Json
$env:D3_SOURCE_SHA = $m.sourceCommit
$product = "$env:LOCALAPPDATA\Stride Plan D3 I09 Acceptance"
foreach ($path in @($product, "$env:APPDATA\com.strideplan.d3i09test", "$env:LOCALAPPDATA\com.strideplan.d3i09test")) {
    if (Test-Path -LiteralPath $path) { throw 'D3 profile or installation already exists. Check baseline.' }
}
if ((Get-FileHash .\candidate.exe).Hash -cne $m.installerSha256) { throw 'Guest installer hash mismatch.' }
Write-Output 'Installing verified candidate'
$p = Start-Process .\candidate.exe -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "Installer exited $($p.ExitCode)" }
if ((Get-FileHash "$product\stride-plan-d3-i09-acceptance.exe").Hash -cne $m.binarySha256) {
    throw 'Installed binary hash mismatch.'
}
Write-Output 'Installed binary verified'
# Windows PowerShell turns redirected native stderr (including Node warnings)
# into error records. Preserve diagnostics and use the native exit code.
try {
    $ErrorActionPreference = 'Continue'
    & .\node.exe --experimental-strip-types scripts/d3-i09-packaged-smoke.mjs
} finally { $ErrorActionPreference = 'Stop' }
if ($LASTEXITCODE -ne 0) { throw "D3 smoke exited $LASTEXITCODE. Check WebView2 and guest desktop access." }
Write-Output 'D3_VM_SMOKE_OK'
