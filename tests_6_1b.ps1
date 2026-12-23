# WarungOS - tests_6_1b.ps1
# Tes API pengeluaran (6.1b). Server harus menyala (npm run dev di folder server).
# Password diketik di jendela login yang muncul, tidak pernah ditulis di file ini.
# Data tes yang tersisa (permanen): 2 pengeluaran, 1 pembatalan, 1 kategori nonaktif "Tes Kategori", 1 shift kasir terbuka.

$ErrorActionPreference = 'Stop'
$Base = 'http://127.0.0.1:3000'
$script:Pass = 0
$script:Fail = 0

function Call {
  param($Session, [string]$Method, [string]$Path, $Body = $null)
  $params = @{ Uri = "$Base$Path"; Method = $Method; WebSession = $Session; UseBasicParsing = $true }
  if ($null -ne $Body) {
    $params.Body = ($Body | ConvertTo-Json -Depth 5 -Compress)
    $params.ContentType = 'application/json'
  }
  $status = 0
  $text = ''
  try {
    $r = Invoke-WebRequest @params
    $status = [int]$r.StatusCode
    $text = $r.Content
  } catch {
    $resp = $_.Exception.Response
    if ($null -eq $resp) {
      return [pscustomobject]@{ Status = 0; Json = $null; Text = $_.Exception.Message }
    }
    $status = [int]$resp.StatusCode
    $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
    $text = $reader.ReadToEnd()
  }
  $json = $null
  try { $json = $text | ConvertFrom-Json } catch { }
  return [pscustomobject]@{ Status = $status; Json = $json; Text = $text }
}

function Check {
  param([string]$Name, $Actual, $Expected, [string]$Detail = '')
  if ("$Actual" -eq "$Expected") {
    $script:Pass++
    Write-Host ("PASS  {0}  (hasil: {1})" -f $Name, $Actual) -ForegroundColor Green
  } else {
    $script:Fail++
    Write-Host ("FAIL  {0}  (diharapkan: {1}, hasil: {2}) {3}" -f $Name, $Expected, $Actual, $Detail) -ForegroundColor Red
  }
}

function Login {
  param([string]$Label)
  $cred = Get-Credential -Message "Login sebagai $Label"
  if ($null -eq $cred) { throw "Login $Label dibatalkan" }
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $r = Call $session 'POST' '/api/auth/login' @{ username = $cred.UserName; password = $cred.GetNetworkCredential().Password }
  if ($r.Status -ne 200) { throw "LOGIN GAGAL untuk ${Label}: status $($r.Status) $($r.Text)" }
  Write-Host "Login $Label berhasil" -ForegroundColor Cyan
  return $session
}

$owner = Login 'OWNER (firnando)'
$kasir = Login 'KASIR (kasir)'

$today = (Get-Date).ToString('yyyy-MM-dd')
$yesterday = (Get-Date).AddDays(-1).ToString('yyyy-MM-dd')
$future = (Get-Date).AddDays(3).ToString('yyyy-MM-dd')

Write-Host ''
Write-Host '--- Kategori ---'
$r = Call $kasir 'GET' '/api/expense-categories'
Check '1. Kasir melihat kategori aktif (6)' @($r.Json).Count 6
$kemasanId = (@($r.Json) | Where-Object { $_.name -eq 'Kemasan' }).id
$listrikId = (@($r.Json) | Where-Object { $_.name -eq 'Listrik dan air' }).id

$r = Call $kasir 'POST' '/api/expense-categories' @{ name = 'Tes Kategori' }
Check '2. Kasir tidak boleh membuat kategori (403)' $r.Status 403

$r = Call $owner 'POST' '/api/expense-categories' @{ name = 'Tes Kategori' }
Check '3a. Owner membuat kategori (201)' $r.Status 201
$testCatId = $r.Json.id
$r = Call $owner 'POST' '/api/expense-categories' @{ name = 'tes kategori' }
Check '3b. Nama kembar beda huruf ditolak (409)' $r.Status 409

$r = Call $owner 'PATCH' "/api/expense-categories/$testCatId" @{ isActive = $false }
Check '4a. Owner menonaktifkan kategori (200)' $r.Status 200
$r = Call $kasir 'GET' '/api/expense-categories'
Check '4b. Kasir hanya melihat yang aktif (6)' @($r.Json).Count 6
$r = Call $owner 'GET' '/api/expense-categories?all=true'
Check '4c. Owner dengan all=true melihat semua (7)' @($r.Json).Count 7
$r = Call $kasir 'GET' '/api/expense-categories?all=true'
Check '4d. Kasir dengan all=true tetap hanya yang aktif (6)' @($r.Json).Count 6

Write-Host ''
Write-Host '--- Mencatat pengeluaran ---'
$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 5000; method = 'cash'; description = 'beli plastik' }
Check '5. Kasir tunai tanpa shift ditolak (409)' $r.Status 409

$r = Call $kasir 'POST' '/api/shifts/open' @{ openingCash = 100000 }
Check '6. Kasir membuka shift (201)' $r.Status 201

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 5000; method = 'cash'; description = 'beli plastik' }
Check '7. Kasir mencatat pengeluaran tunai (201)' $r.Status 201
$cashExpenseId = $r.Json.id

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 5000; method = 'transfer'; description = 'tes' }
Check '8. Kasir non-tunai ditolak (403)' $r.Status 403

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 5000; method = 'cash'; description = 'tes'; expenseDate = $yesterday }
Check '9. Tunai dengan tanggal kemarin ditolak (400)' $r.Status 400

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 1234.567; method = 'cash'; description = 'tes' }
Check '10a. Tiga angka desimal ditolak (400)' $r.Status 400
$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 0; method = 'cash'; description = 'tes' }
Check '10b. Jumlah 0 ditolak (400)' $r.Status 400
$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $kemasanId; amount = 5000; method = 'cash'; description = '   ' }
Check '10c. Keterangan kosong ditolak (400)' $r.Status 400

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $testCatId; amount = 5000; method = 'cash'; description = 'tes' }
Check '11. Kategori nonaktif ditolak (400)' $r.Status 400

$r = Call $owner 'POST' '/api/expenses' @{ categoryId = $listrikId; amount = 250000; method = 'transfer'; description = 'tagihan listrik' }
Check '12a. Owner mencatat transfer (201)' $r.Status 201
$transferExpenseId = $r.Json.id
$r = Call $owner 'POST' '/api/expenses' @{ categoryId = $listrikId; amount = 1000; method = 'transfer'; description = 'tes'; expenseDate = $future }
Check '12b. Tanggal masa depan ditolak (400)' $r.Status 400
$r = Call $owner 'POST' '/api/expenses' @{ categoryId = $listrikId; amount = 1000; method = 'cash'; description = 'tes' }
Check '12c. Owner tunai tanpa shift ditolak (409)' $r.Status 409

Write-Host ''
Write-Host '--- Daftar ---'
$r = Call $kasir 'GET' '/api/expenses'
Check '13a. Kasir melihat 1 pengeluaran miliknya' $r.Json.count 1
Check '13b. Total kasir' $r.Json.total '5000.00'
$r = Call $owner 'GET' '/api/expenses'
Check '13c. Owner melihat 2 pengeluaran' $r.Json.count 2
Check '13d. Total owner' $r.Json.total '255000.00'
$r = Call $owner 'GET' "/api/expenses?date=$yesterday"
Check '13e. Kemarin kosong' $r.Json.count 0

Write-Host ''
Write-Host '--- Membatalkan pengeluaran ---'
$r = Call $kasir 'POST' "/api/expenses/$cashExpenseId/void" @{ reason = 'salah catat' }
Check '14a. Kasir tidak boleh membatalkan (403)' $r.Status 403
$r = Call $owner 'POST' "/api/expenses/$cashExpenseId/void" @{ reason = 'ab' }
Check '14b. Alasan terlalu pendek (400)' $r.Status 400
$r = Call $owner 'POST' '/api/expenses/00000000-0000-4000-8000-000000000000/void' @{ reason = 'salah catat' }
Check '14c. Pengeluaran tidak ada (404)' $r.Status 404
$r = Call $owner 'POST' "/api/expenses/$cashExpenseId/void" @{ reason = 'salah catat' }
Check '14d. Owner membatalkan pengeluaran tunai (201)' $r.Status 201
Check '14e. Uang tunai kembali ke laci' $r.Json.cashReturned $true
$r = Call $owner 'POST' "/api/expenses/$cashExpenseId/void" @{ reason = 'salah catat lagi' }
Check '14f. Pembatalan kedua ditolak (409)' $r.Status 409

$r = Call $owner 'GET' '/api/expenses'
Check '15a. Setelah batal: hanya 1 yang dihitung' $r.Json.count 1
Check '15b. Total setelah batal' $r.Json.total '250000.00'
Check '15c. Semua baris tetap tampil (2)' @($r.Json.rows).Count 2
$cancelled = @($r.Json.rows) | Where-Object { $_.status -eq 'cancelled' }
Check '15d. Alasan pembatalan tampil' $cancelled.voidReason 'salah catat'
$r = Call $kasir 'GET' '/api/expenses'
Check '15e. Kasir: total setelah batal' $r.Json.total '0.00'

Write-Host ''
Write-Host ("HASIL: {0} lulus, {1} gagal" -f $script:Pass, $script:Fail)
if ($script:Fail -eq 0) {
  Write-Host 'SEMUA TES LULUS. Shift kasir sengaja dibiarkan terbuka untuk tes 6.1c.' -ForegroundColor Green
} else {
  Write-Host 'Ada tes yang gagal. Tempel seluruh output ke chat.' -ForegroundColor Red
}
