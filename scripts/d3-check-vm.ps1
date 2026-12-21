$ErrorActionPreference = 'Stop'
$system = Get-CimInstance Win32_ComputerSystemProduct
# SMBIOS may report the first three UUID fields with swapped byte order.
if ($system.Name -notlike 'VirtualBox*' -or $system.UUID -notin @(
    '0f4f5ba1-7bc6-4626-afc5-f8372cb138fb',
    'a15b4f0f-c67b-2646-afc5-f8372cb138fb'
)) { throw 'Expected the dedicated Stride Plan Education VM.' }
if ($env:RUNNER_TEMP -ne 'C:\Windows\Temp\StrideD3' -or
    $env:USERPROFILE -notmatch '^C:\\Users\\[^\\]+$' -or
    $env:APPDATA -ne "$env:USERPROFILE\AppData\Roaming" -or
    $env:LOCALAPPDATA -ne "$env:USERPROFILE\AppData\Local") {
    throw 'Expected a local disposable guest profile and fixed VM staging path.'
}
