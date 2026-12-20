import { useEffect, useState } from 'react'

// Change this to the real store name (and add an address or phone line if you like)
const STORE_NAME = 'WarungOS'

type Sale = {
  id: string
  number: string
  createdAt: string
  total: string
  status: string
  cancelReason: string | null
  cashier: string
  customer: string | null
  tier: string
  items: { id: string; name: string; unit: string; qty: string; price: string; lineTotal: string }[]
  payments: { method: string; amount: string; tendered: string | null }[]
  receivable: { amount: string; dueDate: string | null } | null
  change: string
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const qtyFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const methodName: Record<string, string> = { cash: 'Tunai', qris: 'QRIS' }

type Props = { saleId: string; onClose: () => void }

// The receipt on screen. "Cetak struk" uses the browser's print function (see the print rules in index.css).
function ReceiptView({ saleId, onClose }: Props) {
  const [sale, setSale] = useState<Sale | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch(`/api/sales/${saleId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('API error')
        const data = await response.json()
        if (!cancelled) setSale(data)
      })
      .catch(() => {
        if (!cancelled) setError('Gagal memuat struk')
      })
    return () => {
      cancelled = true
    }
  }, [saleId])

  return (
    <div className="border-line bg-surface space-y-3 rounded-xl border p-4">
      <div className="no-print flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={!sale} onClick={() => window.print()}>
          Cetak struk
        </button>
        <button onClick={onClose}>Tutup</button>
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {!sale && !error && <p className="text-muted">Memuat...</p>}
      {sale && (
        <div id="receipt" className="mx-auto w-full max-w-xs font-mono text-sm">
          <p className="text-center text-base font-bold">{STORE_NAME}</p>
          <p className="text-center">{sale.number}</p>
          <p className="text-center">{dateTime.format(new Date(sale.createdAt))}</p>
          <p className="text-center">Kasir: {sale.cashier}</p>
          {sale.customer && <p className="text-center">Pelanggan: {sale.customer}</p>}
          {sale.status === 'cancelled' && (
            <p className="my-1 border border-dashed p-1 text-center font-bold">
              DIBATALKAN{sale.cancelReason ? `: ${sale.cancelReason}` : ''}
            </p>
          )}
          <hr className="my-2 border-dashed" />
          {sale.items.map((item) => (
            <div key={item.id} className="mb-1">
              <p>{item.name}</p>
              <p className="flex justify-between">
                <span>
                  {qtyFormat.format(Number(item.qty))} {item.unit} x {rupiah.format(Number(item.price))}
                </span>
                <span>{rupiah.format(Number(item.lineTotal))}</span>
              </p>
            </div>
          ))}
          <hr className="my-2 border-dashed" />
          <p className="flex justify-between font-bold">
            <span>TOTAL</span>
            <span>{rupiah.format(Number(sale.total))}</span>
          </p>
          {sale.payments.map((p) => (
            <div key={p.method}>
              <p className="flex justify-between">
                <span>{methodName[p.method] ?? p.method}</span>
                <span>{rupiah.format(Number(p.amount))}</span>
              </p>
              {p.method === 'cash' && p.tendered !== null && Number(p.tendered) > Number(p.amount) && (
                <p className="flex justify-between">
                  <span>Diterima</span>
                  <span>{rupiah.format(Number(p.tendered))}</span>
                </p>
              )}
            </div>
          ))}
          {Number(sale.change) > 0 && (
            <p className="flex justify-between">
              <span>Kembalian</span>
              <span>{rupiah.format(Number(sale.change))}</span>
            </p>
          )}
          {sale.receivable && (
            <p className="flex justify-between">
              <span>Kasbon{sale.receivable.dueDate ? ` (tempo ${sale.receivable.dueDate})` : ''}</span>
              <span>{rupiah.format(Number(sale.receivable.amount))}</span>
            </p>
          )}
          <hr className="my-2 border-dashed" />
          <p className="text-center">Terima kasih</p>
        </div>
      )}
    </div>
  )
}

export default ReceiptView
