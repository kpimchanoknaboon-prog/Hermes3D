[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

function Test-OfficeEndpoint([string]$Url) {
    $statusCode = & curl.exe --noproxy '*' --silent --output NUL --write-out '%{http_code}' --max-time 3 $Url
    return ($LASTEXITCODE -eq 0 -and $statusCode -match '^2\d\d$')
}

function Wait-OfficeEndpoint([string]$Url, [string]$Service) {
    $deadline = (Get-Date).AddSeconds(45)
    do {
        if (Test-OfficeEndpoint $Url) {
            return
        }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)
    throw "$Service did not respond. Check the startup logs in $env:TEMP."
}

function Test-OfficeListener([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $client.Connect('127.0.0.1', $Port)
        return $true
    } catch [System.Net.Sockets.SocketException] {
        return $false
    } finally {
        $client.Dispose()
    }
}

try {
    $gatewayUrl = 'http://127.0.0.1:9120/'
    if (!(Test-OfficeEndpoint $gatewayUrl)) {
        if (!(Test-OfficeListener 9120)) {
            $hermesDirectory = Join-Path $env:LOCALAPPDATA 'hermes'
            $envFile = Join-Path $hermesDirectory '.env'
            $tokenLine = Get-Content -LiteralPath $envFile |
                Where-Object { $_ -match '^\s*HERMES3D_OFFICE_TOKEN\s*=' } |
                Select-Object -First 1
            if (!$tokenLine) {
                throw 'HERMES3D_OFFICE_TOKEN is missing from the Hermes .env file.'
            }
            $officeToken = ($tokenLine -split '=', 2)[1].Trim().Trim([char]34, [char]39)
            if (!$officeToken) {
                throw 'HERMES3D_OFFICE_TOKEN is empty in the Hermes .env file.'
            }
            $priorToken = $env:HERMES_DASHBOARD_SESSION_TOKEN
            try {
                $env:HERMES_DASHBOARD_SESSION_TOKEN = $officeToken
                Start-Process -FilePath (Join-Path $hermesDirectory 'bin\hermes.exe') `
                    -ArgumentList 'serve', '--host', '127.0.0.1', '--port', '9120', '--skip-build' `
                    -WorkingDirectory $PSScriptRoot -WindowStyle Hidden `
                    -RedirectStandardOutput (Join-Path $env:TEMP 'hermes-office-9120.log') `
                    -RedirectStandardError (Join-Path $env:TEMP 'hermes-office-9120.err.log')
            } finally {
                $env:HERMES_DASHBOARD_SESSION_TOKEN = $priorToken
            }
        }
        Wait-OfficeEndpoint $gatewayUrl 'Hermes on port 9120'
    }
    Write-Host 'Hermes on port 9120 is ready.'

    $officeUrl = 'http://127.0.0.1:3000/office'
    if (!(Test-OfficeEndpoint $officeUrl)) {
        if (!(Test-OfficeListener 3000)) {
            # Listen on the home network too (phone on WiFi). Other devices
            # need the access key from .env; this PC itself never does.
            $accessLine = Get-Content -LiteralPath (Join-Path $PSScriptRoot '.env') |
                Where-Object { $_ -match '^\s*STUDIO_ACCESS_TOKEN\s*=' } |
                Select-Object -First 1
            if ($accessLine) {
                $env:STUDIO_ACCESS_TOKEN = ($accessLine -split '=', 2)[1].Trim().Trim([char]34, [char]39)
                $env:HOST = '::'  # dual-stack: IPv4 + IPv6 (localhost may resolve to ::1)
            } else {
                $env:HOST = '127.0.0.1'
            }
            $env:PORT = '3000'
            Start-Process -FilePath (Get-Command node.exe).Source `
                -ArgumentList 'server/index.js' `
                -WorkingDirectory $PSScriptRoot -WindowStyle Hidden `
                -RedirectStandardOutput (Join-Path $env:TEMP 'hermes-office-3000.log') `
                -RedirectStandardError (Join-Path $env:TEMP 'hermes-office-3000.err.log')
        }
        Wait-OfficeEndpoint $officeUrl 'Hermes3D on port 3000'
    }
    Write-Host 'Hermes3D is ready at http://localhost:3000/office'
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
