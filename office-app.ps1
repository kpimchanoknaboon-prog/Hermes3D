# เปิดออฟฟิศ Hermes3D แบบโปรแกรม: เปิดหน้าต่างเว็บแยก, ปิดหน้าต่าง = หยุดตัวรันทั้งหมด
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$profileDir = Join-Path $env:LOCALAPPDATA 'Hermes3D-app-profile'
$officeUrl = 'http://localhost:3000/office'
$chromeArgs = @("--user-data-dir=`"$profileDir`"", "--app=$officeUrl",
    '--start-maximized', '--no-first-run', '--no-default-browser-check', '--disable-features=Translate')

# กันเปิดซ้อน: ถ้าหน้าต่างออฟฟิศเปิดอยู่แล้ว เปิดอีกหน้าต่างในตัวเดิม
$running = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
    Where-Object { $_.CommandLine -like "*$profileDir*" -and $_.CommandLine -notlike '*--type=*' }
if ($running) {
    Start-Process $chrome -WindowStyle Maximized -ArgumentList $chromeArgs
    exit 0
}

# 1) ป้ายเล็ก "กำลังเปิดออฟฟิศ…" ระหว่างรอตัวรัน
$splash = New-Object Windows.Forms.Form
$splash.FormBorderStyle = 'None'; $splash.StartPosition = 'CenterScreen'; $splash.TopMost = $true
$splash.Size = New-Object Drawing.Size 320, 90; $splash.BackColor = [Drawing.Color]::FromArgb(22, 22, 26)
$splash.ShowInTaskbar = $true; $splash.Text = 'ออฟฟิศ Hermes3D'
$label = New-Object Windows.Forms.Label
$label.Dock = 'Fill'; $label.TextAlign = 'MiddleCenter'; $label.ForeColor = [Drawing.Color]::FromArgb(221, 221, 221)
$label.Font = New-Object Drawing.Font 'Segoe UI', 12; $label.Text = 'กำลังเปิดออฟฟิศ…'
$splash.Controls.Add($label); $splash.Show(); [Windows.Forms.Application]::DoEvents()

# 2) สตาร์ตตัวรัน (สคริปต์เดิม) — ห้ามต่อ pipe: ตัวรันจะถือ pipe ค้างจนสคริปต์นี้รอไม่จบ
$starter = Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'start-hermes-office.ps1')`"")
$null = $starter.Handle
while (!$starter.WaitForExit(200)) { [Windows.Forms.Application]::DoEvents() }
$splash.Close()
if ($starter.ExitCode -ne 0) {
    [Windows.Forms.MessageBox]::Show("เปิดออฟฟิศไม่สำเร็จ`nดู log: $env:TEMP\hermes-office-*.log", 'ออฟฟิศ Hermes3D') | Out-Null
}

# 3) เปิดหน้าต่างออฟฟิศ แล้วรอจนปิด
#    (-WindowStyle จำเป็น: ตัวเปิด .vbs ซ่อนหน้าต่าง Chrome จะซ่อนตามถ้าไม่ระบุ)
if ($starter.ExitCode -eq 0) {
    $win = Start-Process $chrome -PassThru -WindowStyle Maximized -ArgumentList $chromeArgs
    $win.WaitForExit()
}

# 4) ปิดตัวรัน: Hermes3D (พอร์ต 3000) และ hermes serve (พอร์ต 9120) พร้อมตัวลูกและตัวแม่ที่เป็น launcher
function Stop-Tree([int]$ProcId) {
    Get-CimInstance Win32_Process -Filter "ParentProcessId=$ProcId" | ForEach-Object { Stop-Tree $_.ProcessId }
    Stop-Process -Id $ProcId -Force -ErrorAction SilentlyContinue
}
foreach ($port in 3000, 9120) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object {
            $p = Get-CimInstance Win32_Process -Filter "ProcessId=$_"
            if (!$p) { return }
            $ok = ($port -eq 3000 -and $p.Name -eq 'node.exe' -and $p.CommandLine -like '*server/index.js*') -or
                  ($port -eq 9120 -and $p.CommandLine -like '*hermes*serve*9120*')
            if (!$ok) { return }
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
            Stop-Tree $p.ProcessId
            if ($parent -and $parent.Name -eq 'hermes.exe') { Stop-Process -Id $parent.ProcessId -Force -ErrorAction SilentlyContinue }
        }
}
