# WarungOS - restore-test.ps1
# Memulihkan backup terbaru ke database sementara (warungos_restore_test), membandingkannya
# dengan database asli, lalu menghapus database sementara itu.
# Meminta password user "postgres" (admin) satu kali. Ketik langsung di jendela ini, bukan di chat.
# Jalankan saat toko tidak sedang berjualan, supaya angkanya tidak berubah selama tes.

param(
  [string]$BackupDir = 'D:\warungos-backups',
  [string]$BackupFile = '',
  [switch]$KeepTestDb
)

$ErrorActionPreference = 'Stop'

$PgBin  = 'D:\PostgreSQL\18\bin'
$DbHost = '127.0.0.1'
$DbPort = '5432'
$DbName = 'warungos'
$DbUser = 'warungos_app'
$TestDb = 'warungos_restore_test'

$Psql      = Join-Path $PgBin 'psql.exe'
$PgRestore = Join-Path $PgBin 'pg_restore.exe'

function Invoke-Native {
  param([string]$Exe, [string[]]$Arguments)
  $ErrorActionPreference = 'Continue'
  $lines = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
  $script:NativeExit = $LASTEXITCODE
  $script:NativeOutput = ($lines -join "`n").Trim()
}

function Get-Value {
  param([string]$Database, [string]$Sql)
  Invoke-Native $Psql @('-h', $DbHost, '-p', $DbPort, '-U', $DbUser, '-d', $Database, '-w', '-X', '-t', '-A', '-c', $Sql)
  if ($script:NativeExit -ne 0) {
    throw "Query gagal di database ${Database}: $($script:NativeOutput)"
  }
  return $script:NativeOutput
}

$results = New-Object System.Collections.ArrayList
function Add-Result {
  param([string]$Name, [string]$Original, [string]$Restored)
  $same = 'TIDAK'
  if ($Original -eq $Restored) { $same = 'YA' }
  [void]$results.Add([pscustomobject]@{
    Pemeriksaan   = $Name
    Asli          = $Original
    Hasil_Restore = $Restored
    Sama          = $same
  })
}

$exitCode = 1
try {
  foreach ($exe in @($Psql, $PgRestore)) {
    if (-not (Test-Path $exe)) { throw "Program tidak ditemukan: $exe" }
  }

  # 1. Pilih file backup
  if ($BackupFile -eq '') {
    $latest = Get-ChildItem -Path $BackupDir -Filter 'warungos_*.dump' -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending | Select-Object -First 1
    if (-not $latest) { throw "Tidak ada file backup di $BackupDir. Jalankan backup.ps1 dulu." }
    $BackupFile = $latest.FullName
  }
  if (-not (Test-Path $BackupFile)) { throw "File backup tidak ditemukan: $BackupFile" }
  Write-Host "File backup yang dites: $BackupFile"
  Write-Host ''

  # 2. Buat database sementara (butuh admin postgres; password diminta oleh psql di jendela ini)
  Write-Host 'Membuat database sementara. Ketik password user postgres kalau diminta.'
  $ErrorActionPreference = 'Continue'
  & $Psql -h $DbHost -p $DbPort -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $TestDb" -c "CREATE DATABASE $TestDb OWNER $DbUser"
  $adminCode = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  if ($adminCode -ne 0) { throw 'Gagal membuat database sementara (password postgres salah?).' }

  # 3. Pulihkan backup ke database sementara
  Write-Host 'Memulihkan backup...'
  Invoke-Native $PgRestore @('-h', $DbHost, '-p', $DbPort, '-U', $DbUser, '-d', $TestDb, '-w', $BackupFile)
  if ($script:NativeExit -ne 0) {
    throw "pg_restore gagal (kode $($script:NativeExit)): $($script:NativeOutput)"
  }

  # 4. Bandingkan: jumlah baris setiap tabel
  $tableSql = "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name"
  $originalTables = @((Get-Value $DbName $tableSql) -split "`n" | Where-Object { $_.Trim() -ne '' })
  $restoredTables = @((Get-Value $TestDb $tableSql) -split "`n" | Where-Object { $_.Trim() -ne '' })
  Add-Result 'Jumlah tabel' ([string]$originalTables.Count) ([string]$restoredTables.Count)

  foreach ($table in $originalTables) {
    $name = $table.Trim()
    $countSql = "select count(*) from $name"
    Add-Result "Baris di $name" (Get-Value $DbName $countSql) (Get-Value $TestDb $countSql)
  }

  # 5. Bandingkan: riwayat migrasi, total uang, nomor urut, trigger
  $migrationSql = 'select count(*) from drizzle.__drizzle_migrations'
  Add-Result 'Riwayat migrasi' (Get-Value $DbName $migrationSql) (Get-Value $TestDb $migrationSql)

  $salesSql = 'select coalesce(sum(total), 0) from sales'
  Add-Result 'Total penjualan (Rp)' (Get-Value $DbName $salesSql) (Get-Value $TestDb $salesSql)

  $paymentsSql = 'select coalesce(sum(amount), 0) from sale_payments'
  Add-Result 'Total pembayaran (Rp)' (Get-Value $DbName $paymentsSql) (Get-Value $TestDb $paymentsSql)

  $sequenceSql = "select coalesce(string_agg(sequencename || '=' || coalesce(last_value::text, 'null'), ', ' order by sequencename), '') from pg_sequences where schemaname = 'public'"
  Add-Result 'Nomor urut (sequence)' (Get-Value $DbName $sequenceSql) (Get-Value $TestDb $sequenceSql)

  $triggerSql = 'select count(*) from pg_trigger where not tgisinternal'
  Add-Result 'Jumlah trigger pelindung' (Get-Value $DbName $triggerSql) (Get-Value $TestDb $triggerSql)

  # 6. Tampilkan hasil
  Write-Host ''
  $results | Format-Table -AutoSize | Out-String | Write-Host
  $bad = @($results | Where-Object { $_.Sama -ne 'YA' })
  if ($bad.Count -eq 0) {
    Write-Host "HASIL: LULUS. Backup berhasil dipulihkan dan semua $($results.Count) pemeriksaan sama dengan database asli." -ForegroundColor Green
    $exitCode = 0
  } else {
    Write-Host "HASIL: GAGAL. $($bad.Count) pemeriksaan berbeda (lihat kolom Sama = TIDAK)." -ForegroundColor Red
    Write-Host 'Kalau ada penjualan atau pembelian baru sejak backup dibuat, bedanya wajar: jalankan backup.ps1 lagi lalu ulangi tes ini.'
  }
}
catch {
  Write-Host "GAGAL: $($_.Exception.Message)" -ForegroundColor Red
}
finally {
  if (-not $KeepTestDb) {
    Invoke-Native $Psql @('-h', $DbHost, '-p', $DbPort, '-U', $DbUser, '-d', $DbName, '-w', '-X', '-c', "DROP DATABASE IF EXISTS $TestDb")
    if ($script:NativeExit -eq 0) {
      Write-Host "Database sementara $TestDb sudah dihapus."
    } else {
      Write-Host "Peringatan: database sementara $TestDb belum terhapus: $($script:NativeOutput)" -ForegroundColor Yellow
    }
  }
}
exit $exitCode