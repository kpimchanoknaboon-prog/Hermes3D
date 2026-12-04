# Rebuild Hermes3D with only a few seconds of downtime:
# build into .next-new while the live server keeps running, then stop the
# server, swap .next-new -> .next, and start it again.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$log = Join-Path $env:TEMP 'hermes3d-build.log'
if (Test-Path .next-new) { Remove-Item .next-new -Recurse -Force }
# next build adds the side folder to tsconfig includes; keep tsconfig as it was.
$tsconfig = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tsconfig.json'))
$env:NEXT_DIST_DIR = '.next-new'
# Webpack, not Turbopack: Turbopack cannot read the new Google Fonts URLs (Dec 2026).
cmd /c "npx next build --webpack > `"$log`" 2>&1"
$code = $LASTEXITCODE
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'tsconfig.json'), $tsconfig)
Remove-Item Env:NEXT_DIST_DIR
if ($code -ne 0) { Get-Content $log -Tail 30; throw "Build failed (exit $code); the live office was not touched." }
$listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if ($listener) { Stop-Process -Id $listener.OwningProcess -Force; Start-Sleep -Milliseconds 500 }
if (Test-Path .next-old) { Remove-Item .next-old -Recurse -Force }
if (Test-Path .next) { Rename-Item .next .next-old }
Rename-Item .next-new .next
& (Join-Path $PSScriptRoot 'start-hermes-office.ps1')
if (Test-Path .next-old) { Remove-Item .next-old -Recurse -Force -ErrorAction SilentlyContinue }
