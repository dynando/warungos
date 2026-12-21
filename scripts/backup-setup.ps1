# WarungOS - backup-setup.ps1
# Dijalankan SATU KALI. Menyimpan password database ke file pgpass.conf milik akun Windows Anda
# (di folder AppData, bukan di proyek dan bukan di Git) supaya backup otomatis tidak perlu password.

$ErrorActionPreference = 'Stop'

$PgBin  = 'D:\PostgreSQL\18\bin'
$DbHost = '127.0.0.1'
$DbPort = '5432'
$DbName = 'warungos'
$DbUser = 'warungos_app'

$Psql = Join-Path $PgBin 'psql.exe'
if (-not (Test-Path $Psql)) {
  Write-Host "GAGAL: psql.exe tidak ditemukan di $PgBin" -ForegroundColor Red
  exit 1
}

Write-Host "Ketik password database untuk user $DbUser."
Write-Host 'Huruf yang diketik tidak terlihat di layar. Itu normal. Tekan Enter kalau sudah selesai.'
$secure = Read-Host -Prompt 'Password' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if ([string]::IsNullOrEmpty($plain)) {
  Write-Host 'GAGAL: password kosong.' -ForegroundColor Red
  exit 1
}

# Di pgpass.conf, tanda \ dan : di dalam password harus diberi garis miring di depannya
$escaped = $plain.Replace('\', '\\').Replace(':', '\:')
$prefix  = "${DbHost}:${DbPort}:*:${DbUser}:"
$newLine = "${prefix}${escaped}"

$dir = Join-Path $env:APPDATA 'postgresql'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$file = Join-Path $dir 'pgpass.conf'

# Pertahankan baris lain yang sudah ada, ganti hanya baris untuk user ini
$keep = @()
if (Test-Path $file) {
  $keep = @(Get-Content -Path $file | Where-Object {
    $_.Trim() -ne '' -and -not $_.StartsWith($prefix, [StringComparison]::Ordinal)
  })
}
$all  = @($keep) + @($newLine)
$text = ($all -join "`n") + "`n"
[System.IO.File]::WriteAllText($file, $text, (New-Object System.Text.UTF8Encoding($false)))

$plain = $null
$escaped = $null
$newLine = $null
$text = $null
$all = $null

Write-Host "Password tersimpan di: $file"
Write-Host 'Mengetes koneksi ke database...'

$ErrorActionPreference = 'Continue'
$out = (& $Psql -h $DbHost -p $DbPort -U $DbUser -d $DbName -w -X -t -A -c 'select 1' 2>&1 | ForEach-Object { "$_" }) -join "`n"
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'

if ($code -ne 0) {
  Write-Host 'GAGAL: tidak bisa masuk ke database. Kemungkinan password salah. Jalankan skrip ini lagi.' -ForegroundColor Red
  Write-Host $out
  exit 1
}
Write-Host 'BERHASIL: koneksi ke database bekerja tanpa menanyakan password.' -ForegroundColor Green
exit 0