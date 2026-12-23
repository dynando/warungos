# WarungOS - tests_6_1c.ps1
# Tes rumus kas shift dengan pengeluaran (6.1c). Server harus menyala (npm run dev di folder server).
# Syarat: shift kasir masih terbuka dari tests_6_1b.ps1 (pengeluaran tunai 5000 sudah dibatalkan di shift itu),
# dan owner belum punya shift terbuka. Password diketik di jendela login, tidak ditulis di file ini.
# Tes ini MENUTUP shift kasir dan shift owner (permanen).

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

$r = Call $kasir 'GET' '/api/expense-categories'
$transportId = (@($r.Json) | Where-Object { $_.name -eq 'Transportasi' }).id
$lainId = (@($r.Json) | Where-Object { $_.name -eq 'Lain-lain' }).id

Write-Host ''
Write-Host '--- Shift kasir (kas awal 100000) ---'
$r = Call $kasir 'GET' '/api/shifts/current'
Check '0. Kasir masih punya shift terbuka' ($null -ne $r.Json) $true

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $transportId; amount = 12000; method = 'cash'; description = 'ongkos antar barang' }
Check '1. Kasir mencatat pengeluaran tunai 12000 (201)' $r.Status 201
$expenseId = $r.Json.id

# Kas diharapkan: 100000 - 5000 (dicatat) + 5000 (dibatalkan) - 12000 = 88000
$r = Call $kasir 'POST' '/api/shifts/close' @{ countedCash = 88000 }
Check '2a. Tutup shift kasir (200)' $r.Status 200
Check '2b. Kas diharapkan 88000.00' $r.Json.expectedCash '88000.00'
Check '2c. Uang masuk bersih -12000.00' $r.Json.cashIn '-12000.00'
Check '2d. Selisih 0.00' $r.Json.difference '0.00'

$r = Call $kasir 'POST' '/api/expenses' @{ categoryId = $transportId; amount = 1000; method = 'cash'; description = 'tes' }
Check '3. Kasir tanpa shift tidak bisa mencatat tunai (409)' $r.Status 409

Write-Host ''
Write-Host '--- Membatalkan pengeluaran dari shift yang sudah tutup ---'
$r = Call $owner 'POST' "/api/expenses/$expenseId/void" @{ reason = 'barang tidak jadi diantar' }
Check '4. Owner tanpa shift tidak bisa menerima uang kembali (409)' $r.Status 409

$r = Call $owner 'POST' '/api/shifts/open' @{ openingCash = 50000 }
Check '5. Owner membuka shift (201)' $r.Status 201

$r = Call $owner 'POST' '/api/expenses' @{ categoryId = $lainId; amount = 3000; method = 'cash'; description = 'beli lakban' }
Check '6. Owner mencatat pengeluaran tunai 3000 (201)' $r.Status 201

$r = Call $owner 'POST' "/api/expenses/$expenseId/void" @{ reason = 'barang tidak jadi diantar' }
Check '7a. Owner membatalkan pengeluaran 12000 (201)' $r.Status 201
Check '7b. Uang kembali ke laci' $r.Json.cashReturned $true

# Kas diharapkan owner: 50000 - 3000 + 12000 = 59000
$r = Call $owner 'POST' '/api/shifts/close' @{ countedCash = 59000 }
Check '8a. Tutup shift owner (200)' $r.Status 200
Check '8b. Kas diharapkan 59000.00' $r.Json.expectedCash '59000.00'
Check '8c. Uang masuk bersih 9000.00' $r.Json.cashIn '9000.00'
Check '8d. Selisih 0.00' $r.Json.difference '0.00'

Write-Host ''
Write-Host '--- Shift kasir yang sudah tutup tidak berubah ---'
$r = Call $owner 'GET' '/api/shifts'
$kasirShift = @($r.Json) | Where-Object { $_.username -eq 'kasir' } | Select-Object -First 1
Check '9a. Kas diharapkan shift kasir tetap 88000.00' $kasirShift.expectedCash '88000.00'
Check '9b. Kas dihitung shift kasir tetap 88000.00' $kasirShift.countedCash '88000.00'

Write-Host ''
Write-Host ("HASIL: {0} lulus, {1} gagal" -f $script:Pass, $script:Fail)
if ($script:Fail -eq 0) {
  Write-Host 'SEMUA TES LULUS.' -ForegroundColor Green
} else {
  Write-Host 'Ada tes yang gagal. Tempel seluruh output ke chat.' -ForegroundColor Red
}
