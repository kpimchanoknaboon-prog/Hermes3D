# Build Hermes3D safely on this PC (replaces rebuild-office.ps1, 9 Dec 2026).
# A build used to run while the 3D office was still open, and the PC froze
# (9 Dec 18:38). This script:
#   1. closes the office window and stops the servers on ports 3000/9120
#   2. refuses to start when free RAM is low
#   3. runs `next build` at below-normal priority so the desktop stays usable
#   4. does NOT reopen the office: open it yourself when the build is done
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$log = Join-Path $env:TEMP 'hermes3d-build.log'

# 1) close the office
$profileDir = Join-Path $env:LOCALAPPDATA 'Hermes3D-app-profile'
Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
    Where-Object { $_.CommandLine -like "*$profileDir*" -and $_.CommandLine -notlike '*--type=*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
foreach ($port in 3000, 9120) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 2
if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Port 3000 is still in use; close the office first.'
}

# 2) enough memory?
$freeMb = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1KB
if ($freeMb -lt 6000) { throw "Only $([int]$freeMb) MB of RAM free; close some programs first." }

# 3) build at low priority
$tsconfig = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tsconfig.json'))
# Webpack, not Turbopack: Turbopack cannot read the Google Fonts URLs (Dec 2026).
# Windows passes a below-normal priority on to child processes, so lowering
# this script first puts npx, node and the build workers below normal too.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
$proc = Start-Process cmd.exe -ArgumentList '/c', "npx next build --webpack > `"$log`" 2>&1" `
    -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
$proc.WaitForExit()
$code = $proc.ExitCode
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'tsconfig.json'), $tsconfig)
if ($code -ne 0) { Get-Content $log -Tail 30; throw "Build failed (exit $code)." }
Write-Host 'Build done. Open the office from the desktop icon.'
