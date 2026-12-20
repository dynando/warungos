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

function History() {
  const [date, setDate] = useState(todayInJakarta())
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [receiptId, setReceiptId] = useState<string | null>(null)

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
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default History
