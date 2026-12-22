#requires -Version 7.4
# Exercise only the guest transport with synthetic commands, never a real VM.
$ErrorActionPreference = 'Stop'
$tokens = $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile(
    "$PSScriptRoot\d3-vm.ps1", [ref]$tokens, [ref]$errors)
if ($errors) { throw $errors[0] }
foreach ($function in $ast.EndBlock.Statements | Where-Object Name -in 'Invoke-Guest','Send-Payload') {
    Invoke-Expression $function.Extent.Text
}
$out = New-Item -ItemType Directory "$env:TEMP\D3Test-$([guid]::NewGuid())"
$log = "$out\run.log"
$result = @{}
$vm = 'synthetic'
function Start-Sleep([int]$Seconds) {}
function Invoke-VBox($Arguments, $Seconds) {
    switch ($Arguments[2]) {
        copyto {
            if ($Arguments.Count -ne 5 -or $Arguments[3] -ne $zip -or $Arguments[4] -ne $archive) {
                throw 'Unexpected copyto options or paths'
            }
            [IO.File]::Copy($Arguments[3], $Arguments[4])
        }
        start {
            $script:launches++
            $code = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Arguments[-1]))
            $code = $code.Replace('C:\Windows\Temp\', "$out\")
            $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))
            powershell.exe -NoProfile -NonInteractive -OutputFormat Text -EncodedCommand $encoded
            if ($LASTEXITCODE) { throw 'Synthetic guest failed' }
        }
        copyfrom {
            $script:reads++
            if ($Phase -eq 'timeout' -or $script:reads -eq 1) { throw 'Not ready yet' }
            Copy-Item (Join-Path $out (Split-Path $Arguments[3] -Leaf)) $Arguments[4]
        }
        default { throw 'Unexpected Guest Control operation' }
    }
}
try {
    $script:launches = $script:reads = 0
    $guest = "$out\StrideD3"
    $archive = "$guest.zip"
    $probe = Invoke-Guest readiness "if ((Test-Path '$guest') -or (Test-Path '$archive')) { throw 'Staging path occupied' }; 'GUEST_READY'" 5
    if ($probe -notmatch 'GUEST_READY' -or $launches -ne 1 -or $reads -ne 2) { throw 'Bad readiness retry' }
    $zip = "$out\payload.zip"
    [IO.File]::WriteAllBytes($zip, [byte[]](1,2,3))
    $result.payloadBytes = 3
    $result.payloadSha256 = (Get-FileHash $zip).Hash
    $check = Send-Payload
    $output = Invoke-Guest intact "$check; 'verified'" 5
    if (!$output.Contains("bytes=3 SHA256=$($result.payloadSha256)") -or !$output.Contains('verified')) {
        throw 'Missing verified transfer evidence'
    }
    foreach ($length in 0,3) {
        [IO.File]::WriteAllBytes($archive, [byte[]]::new($length))
        try {
            Invoke-Guest corrupt "$check; 'should not run'" 5
            throw 'Accepted corrupt transfer'
        } catch {
            if ($_.Exception.Message -notlike 'corrupt failed*') { throw }
        }
        $diagnostic = Get-Content "$out\corrupt.log" -Raw
        if (!$diagnostic.Contains("bytes=$length SHA256=$((Get-FileHash $archive).Hash)") -or
            !$diagnostic.Contains('Transfer mismatch') -or $diagnostic.Contains('should not run')) {
            throw 'Invalid mismatch diagnostics'
        }
    }
    try {
        Invoke-Guest package "'D3_VM_SMOKE_OK'; throw 'synthetic failure'" 5
        throw 'Accepted failed command'
    } catch {
        if ($_.Exception.Message -notlike 'package failed*') { throw }
    }
    if ((Get-Content $log -Raw) -notmatch 'synthetic failure') { throw 'Missing guest error' }
    try {
        Invoke-Guest timeout "'late'" 0
        throw 'Accepted timeout'
    } catch {
        if ($_.Exception.Message -notlike 'timeout did not publish*') { throw }
    }
    'D3 guest transport checks passed'
} finally { Remove-Item -LiteralPath $out.FullName -Force -Recurse }
