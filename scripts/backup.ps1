# WarungOS - backup.ps1
# Membuat satu file backup database (format custom pg_dump) di folder backup,
# memeriksa isinya, lalu menghapus backup lama (menyimpan yang terbaru saja).
# Butuh backup-setup.ps1 sudah dijalankan sekali.

param(
  [string]$BackupDir = 'D:\warungos-backups',
  [int]$Keep = 14
)

$ErrorActionPreference = 'Stop'

$PgBin  = 'D:\PostgreSQL\18\bin'
$DbHost = '127.0.0.1'
$DbPort = '5432'
$DbName = 'warungos'
$DbUser = 'warungos_app'

$PgDump    = Join-Path $PgBin 'pg_dump.exe'
$PgRestore = Join-Path $PgBin 'pg_restore.exe'
$LogFile   = Join-Path $BackupDir 'backup.log'

function Write-Log {
  param([string]$Message)
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Write-Host $line
  Add-Content -Path $LogFile -Value $line
}

# Menjalankan program luar dan menyimpan hasilnya di $script:NativeExit dan $script:NativeOutput
function Invoke-Native {
  param([string]$Exe, [string[]]$Arguments)
  $ErrorActionPreference = 'Continue'
  $lines = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
  $script:NativeExit = $LASTEXITCODE
  $script:NativeOutput = ($lines -join "`n").Trim()
}

$temp = $null
try {
  if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir | Out-Null }
  foreach ($exe in @($PgDump, $PgRestore)) {
    if (-not (Test-Path $exe)) { throw "Program tidak ditemukan: $exe" }
  }

  $stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
  $final = Join-Path $BackupDir "warungos_$stamp.dump"
  $temp  = "$final.partial"
  Write-Log "Mulai backup ke $final"

  # -w = jangan tanya password (pakai pgpass.conf). -Fc = format custom, dikompres.
  Invoke-Native $PgDump @('-h', $DbHost, '-p', $DbPort, '-U', $DbUser, '-d', $DbName, '-w', '-Fc', '-Z', '6', '-f', $temp)
  if ($script:NativeExit -ne 0) {
    throw "pg_dump gagal (kode $($script:NativeExit)): $($script:NativeOutput)"
  }

  $size = (Get-Item $temp).Length
  if ($size -le 0) { throw 'File backup kosong.' }

  # Pemeriksaan: file harus bisa dibaca pg_restore dan berisi data tabel
  Invoke-Native $PgRestore @('--list', $temp)
  if ($script:NativeExit -ne 0) {
    throw "File backup tidak bisa dibaca pg_restore: $($script:NativeOutput)"
  }
  $tableCount = @($script:NativeOutput -split "`n" | Where-Object { $_ -match 'TABLE DATA' }).Count
  if ($tableCount -lt 1) { throw 'File backup tidak berisi data tabel.' }

  Move-Item -Path $temp -Destination $final
  $temp = $null
  $mb = [math]::Round($size / 1MB, 2)
  Write-Log "Backup selesai: $(Split-Path $final -Leaf) ($mb MB, $tableCount tabel berisi data)"

  # Hapus backup lama, simpan $Keep yang terbaru (nama file memuat tanggal, jadi urut nama = urut waktu)
  $old = @(Get-ChildItem -Path $BackupDir -Filter 'warungos_*.dump' | Sort-Object Name -Descending | Select-Object -Skip $Keep)
  foreach ($f in $old) {
    Remove-Item -Path $f.FullName -Force
    Write-Log "Hapus backup lama: $($f.Name)"
  }
  exit 0
}
catch {
  if ($temp -and (Test-Path $temp)) { Remove-Item -Path $temp -Force }
  $message = "GAGAL: $($_.Exception.Message)"
  try { Write-Log $message } catch { Write-Host $message -ForegroundColor Red }
  exit 1
}