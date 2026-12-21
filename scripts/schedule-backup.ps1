# WarungOS - schedule-backup.ps1
# Membuat jadwal harian di Windows Task Scheduler untuk menjalankan backup.ps1.
# Berjalan saat Anda login ke Windows. Kalau laptop mati pada jam itu, backup dijalankan
# begitu laptop menyala lagi.

param(
  [string]$Time = '22:00',
  [string]$TaskName = 'WarungOS Backup'
)

$ErrorActionPreference = 'Stop'

$backupScript = Join-Path $PSScriptRoot 'backup.ps1'
if (-not (Test-Path $backupScript)) {
  Write-Host "GAGAL: backup.ps1 tidak ditemukan di $PSScriptRoot" -ForegroundColor Red
  exit 1
}

$argument  = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $backupScript
$action    = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argument
$trigger   = New-ScheduledTaskTrigger -Daily -At $Time
$settings  = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null

Write-Host "BERHASIL: jadwal '$TaskName' dibuat, setiap hari jam $Time." -ForegroundColor Green
Write-Host 'Menjalankan sekarang: Start-ScheduledTask -TaskName "WarungOS Backup"'
Write-Host 'Melihat hasil terakhir: Get-ScheduledTaskInfo -TaskName "WarungOS Backup"  (LastTaskResult 0 = sukses)'
exit 0