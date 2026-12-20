import { useCallback, useEffect, useState } from 'react'
import ReceiptView from './ReceiptView'

type Row = {
  id: string
  number: string
  createdAt: string
  total: string
  status: string
  cashier: string
  customer: string | null
  methods: string | null
  kasbon: string | null
}
type Data = { date: string; count: number; total: string; rows: Row[] }

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const time = new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const methodName: Record<string, string> = { cash: 'Tunai', qris: 'QRIS' }

function todayInJakarta() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

// The date in words, so nobody has to guess whether the date box reads day/month or month/day
function longDate(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return ''
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

function History({ canCancel }: { canCancel: boolean }) {
  const [date, setDate] = useState(todayInJakarta())
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [receiptId, setReceiptId] = useState<string | null>(null)
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [cancelError, setCancelError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!date) return
    try {
      const response = await fetch(`/api/sales?date=${date}`)
      if (!response.ok) throw new Error('API error')
      setData(await response.json())
      setError('')
    } catch {
      setError('Gagal memuat riwayat penjualan')
    }
  }, [date])

  useEffect(() => {
    load()
  }, [load])

  async function cancelSale(row: Row) {
    if (reason.trim().length < 3) {
      setCancelError('Alasan minimal 3 huruf')
      return
    }
    if (!window.confirm(`Batalkan ${row.number} (${rupiah.format(Number(row.total))})? Pembatalan tidak bisa diurungkan.`)) return
    setBusy(true)
    setCancelError('')
    try {
      const response = await fetch(`/api/sales/${row.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        setCancelError(result.error ?? result.message ?? 'Gagal membatalkan penjualan')
        return
      }
      const refunds = (result.refunds as { method: string; amount: string }[])
        .map((r) => `${methodName[r.method] ?? r.method} ${rupiah.format(Number(r.amount))}`)
        .join(', ')
      setNotice(
        `${row.number} dibatalkan, stok sudah dikembalikan.` +
          (refunds ? ` Kembalikan uang ke pembeli: ${refunds}.` : '') +
          (row.kasbon ? ' Kasbonnya otomatis batal.' : ''),
      )
      setCancelId(null)
      setReason('')
      if (receiptId === row.id) setReceiptId(null)
      await load()
    } catch {
      setCancelError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="no-print text-2xl font-bold">Riwayat penjualan</h1>

      <div className="no-print border-line bg-surface flex flex-wrap items-center gap-3 rounded-xl border p-4">
        <label className="text-sm font-medium">
          Tanggal{' '}
          <input className="ml-1" type="date" value={date} max={todayInJakarta()} onChange={(e) => setDate(e.target.value)} />
        </label>
        <span className="text-sm">{longDate(date)}</span>
        {data && (
          <span className="ml-auto text-sm">
            {data.count} penjualan, total <strong>{rupiah.format(Number(data.total))}</strong>
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="no-print border-line bg-surface rounded-xl border p-3 font-medium">
          {notice}
        </p>
      )}

      {receiptId && <ReceiptView saleId={receiptId} onClose={() => setReceiptId(null)} />}

      {data && data.rows.length === 0 && <p className="text-muted">Tidak ada penjualan pada tanggal ini.</p>}

      {data && data.rows.length > 0 && (
        <ul className="no-print border-line bg-surface divide-line divide-y rounded-xl border">
          {data.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <div className="flex-1">
                <p className="font-medium">
                  {row.number} <span className="text-muted text-sm">{time.format(new Date(row.createdAt))}</span>
                  {row.status === 'cancelled' && <span className="text-danger ml-2 text-sm font-medium">dibatalkan</span>}
                </p>
                <p className="text-muted text-sm">
                  Kasir {row.cashier}
                  {row.customer ? `, ${row.customer}` : ''}
                  {row.methods ? `, ${row.methods.split(',').map((m) => methodName[m] ?? m).join(' + ')}` : ''}
                  {row.kasbon ? `, kasbon ${rupiah.format(Number(row.kasbon))}` : ''}
                </p>
              </div>
              <p className="font-medium">{rupiah.format(Number(row.total))}</p>
              <button className="text-sm" onClick={() => setReceiptId(row.id)}>
                Lihat struk
              </button>
              {canCancel && row.status === 'completed' && (
                <button
                  className="text-sm"
                  onClick={() => {
                    setCancelId(cancelId === row.id ? null : row.id)
                    setReason('')
                    setCancelError('')
                    setNotice('')
                  }}
                >
                  Batalkan
                </button>
              )}
              {cancelId === row.id && (
                <div className="border-line bg-canvas mt-2 basis-full space-y-2 rounded-lg border p-3">
                  <p className="text-sm">
                    Stok barang dikembalikan, dan uang tunai atau QRIS yang sudah dibayar harus dikembalikan ke pembeli.
                    Kasbon (kalau ada) otomatis batal. Pembatalan tidak bisa diurungkan.
                  </p>
                  <label className="block text-sm font-medium">
                    Alasan pembatalan
                    <input
                      className="mt-1 block w-full"
                      value={reason}
                      maxLength={200}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  {cancelError && (
                    <p role="alert" className="text-danger text-sm">
                      {cancelError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      className="bg-primary border-transparent font-semibold text-white"
                      disabled={busy}
                      onClick={() => cancelSale(row)}
                    >
                      {busy ? 'Memproses...' : 'Batalkan penjualan'}
                    </button>
                    <button disabled={busy} onClick={() => setCancelId(null)}>
                      Tidak jadi
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default History
