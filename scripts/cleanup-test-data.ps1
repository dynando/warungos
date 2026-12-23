# WarungOS - cleanup-test-data.ps1
# Membersihkan data uji coba sebelum toko dipakai sungguhan.
# Urutan: konfirmasi -> backup -> tes restore -> pembersihan (admin postgres) -> pemeriksaan akhir.
# Kalau satu langkah gagal, skrip berhenti dan tidak ada data yang dihapus.
# Matikan dulu server (npm run dev) dan tutup aplikasi di browser sebelum menjalankan ini.
# Password postgres diketik langsung di jendela ini, bukan di chat.

$ErrorActionPreference = 'Stop'

$PgBin     = 'D:\PostgreSQL\18\bin'
$DbHost    = '127.0.0.1'
$DbPort    = '5432'
$DbName    = 'warungos'
$DbUser    = 'warungos_app'
$BackupDir = 'D:\warungos-backups'

$Psql          = Join-Path $PgBin 'psql.exe'
$SqlFile       = Join-Path $PSScriptRoot 'cleanup-test-data.sql'
$BackupScript  = Join-Path $PSScriptRoot 'backup.ps1'
$RestoreScript = Join-Path $PSScriptRoot 'restore-test.ps1'
$CleanupLog    = Join-Path $BackupDir 'cleanup.log'

function Write-CleanupLog {
  param([string]$Message)
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Add-Content -Path $CleanupLog -Value $line
}

function Invoke-Native {
  param([string]$Exe, [string[]]$Arguments)
  $ErrorActionPreference = 'Continue'
  $lines = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
  $script:NativeExit = $LASTEXITCODE
  $script:NativeOutput = ($lines -join "`n").Trim()
}

try {
  foreach ($path in @($Psql, $SqlFile, $BackupScript, $RestoreScript)) {
    if (-not (Test-Path $path)) { throw "File tidak ditemukan: $path" }
  }

  Write-Host ''
  Write-Host 'PEMBERSIHAN DATA UJI COBA' -ForegroundColor Yellow
  Write-Host 'Yang DIHAPUS PERMANEN: semua penjualan, shift, kasbon, pembelian, hutang pemasok,'
  Write-Host '  riwayat stok, log audit, sesi login, pelanggan dan pemasok.'
  Write-Host 'Yang DIPERTAHANKAN: pengguna, peran, kategori, tingkat harga, produk, satuan, harga, barcode.'
  Write-Host 'Stok dan modal rata-rata semua produk menjadi 0. Semua orang akan keluar (logout).'
  Write-Host 'Backup dan tes restore dijalankan lebih dulu. Kalau gagal, tidak ada yang dihapus.'
  Write-Host ''
  $answer = Read-Host 'Ketik HAPUS (huruf besar semua) lalu Enter untuk melanjutkan, atau Enter saja untuk batal'
  if ($answer -cne 'HAPUS') {
    Write-Host 'Dibatalkan. Tidak ada yang diubah.'
    exit 0
  }

  Write-Host ''
  Write-Host '1/4 Membuat backup...' -ForegroundColor Cyan
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $BackupScript
  if ($LASTEXITCODE -ne 0) { throw 'Backup gagal. Pembersihan dibatalkan, tidak ada data yang dihapus.' }

  $latest = Get-ChildItem -Path $BackupDir -Filter 'warungos_*.dump' | Sort-Object Name -Descending | Select-Object -First 1
  if (-not $latest) { throw 'File backup tidak ditemukan. Pembersihan dibatalkan.' }

  Write-Host ''
  Write-Host '2/4 Tes restore backup tadi (password postgres akan diminta)...' -ForegroundColor Cyan
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $RestoreScript -BackupFile $latest.FullName
  if ($LASTEXITCODE -ne 0) { throw 'Tes restore gagal. Pembersihan dibatalkan, tidak ada data yang dihapus.' }

  Write-Host ''
  Write-Host '3/4 Membersihkan data (password postgres akan diminta lagi)...' -ForegroundColor Cyan
  $ErrorActionPreference = 'Continue'
  & $Psql -h $DbHost -p $DbPort -U postgres -d $DbName -v ON_ERROR_STOP=1 -f $SqlFile
  $cleanCode = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  if ($cleanCode -ne 0) {
    Write-CleanupLog "GAGAL (kode $cleanCode). Tidak ada perubahan. Backup: $($latest.Name)"
    throw 'Pembersihan gagal dan dibatalkan otomatis (rollback). Data Anda tidak berubah. Tempel pesan error di atas ke chat.'
  }

  Write-Host ''
  Write-Host '4/4 Pemeriksaan akhir...' -ForegroundColor Cyan
  $checkSql = 'select (select count(*) from sales) as penjualan, (select count(*) from purchases) as pembelian, (select count(*) from customers) as pelanggan, (select count(*) from suppliers) as pemasok, (select count(*) from products) as produk, (select count(*) from users) as pengguna, (select coalesce(sum(stock_qty), 0) from products) as total_stok'
  Invoke-Native $Psql @('-h', $DbHost, '-p', $DbPort, '-U', $DbUser, '-d', $DbName, '-w', '-X', '-A', '-F', ' | ', '-c', $checkSql)
  if ($script:NativeExit -ne 0) { throw "Pemeriksaan akhir gagal: $($script:NativeOutput)" }
  Write-Host $script:NativeOutput

  Write-CleanupLog "SELESAI. Backup sebelum pembersihan: $($latest.Name)"
  Write-Host ''
  Write-Host "BERHASIL. Backup sebelum pembersihan disimpan: $($latest.FullName)" -ForegroundColor Green
  Write-Host 'Langkah berikutnya: jalankan server, login lagi, lalu isi stok awal lewat stock count.'
  exit 0
}
catch {
  Write-Host "GAGAL: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}