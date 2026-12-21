import { useCallback, useEffect, useState } from 'react'

type Receivable = {
  id: string
  customerId: string
  customer: string
  saleNumber: string
  saleDate: string
  amount: string
  dueDate: string | null
  paid: string
  outstanding: string
  status: 'unpaid' | 'partial' | 'paid'
  overdue: boolean
}
type Data = { totalOutstanding: string; overdueCount: number; rows: Receivable[] }
type Payment = { id: string; amount: string; method: string; paidDate: string; note: string | null; user: string }
type Detail = { payments: Payment[] }

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const statusLabels = { unpaid: 'Belum dibayar', partial: 'Dicicil', paid: 'Lunas' }
const methodLabels: Record<string, string> = { cash: 'Tunai', qris: 'QRIS', transfer: 'Transfer' }

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

// The date in words, so nobody has to guess whether the date box reads day/month or month/day
function longDate(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return ''
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

async function errorText(response: Response, fallback: string) {
  const data: { error?: string; message?: string } = await response.json().catch(() => ({}))
  return data.error ?? data.message ?? fallback
}

type FormProps = { item: Receivable; onSaved: (message: string) => void; onClose: () => void }

function PaymentForm({ item, onSaved, onClose }: FormProps) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [paidDate, setPaidDate] = useState(today())
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    if (busy) return
    setError('')
    const value = Number(amount)
    if (!(value > 0)) {
      setError('Isi jumlah yang dibayar')
      return
    }
    if (
      !window.confirm(
        `Terima ${rupiah.format(value)} (${methodLabels[method]}) dari ${item.customer} untuk ${item.saleNumber}? Pembayaran tidak bisa diedit atau dihapus.`,
      )
    ) {
      return
    }
    setBusy(true)
    try {
      const response = await fetch(`/api/receivables/${item.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: value,
          method,
          paidDate,
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      })
      if (!response.ok) {
        setError(await errorText(response, 'Gagal menyimpan'))
        return
      }
      const result: { settled: boolean; outstanding: string } = await response.json()
      onSaved(
        result.settled
          ? `Kasbon ${item.saleNumber} (${item.customer}) lunas.`
          : `Pembayaran tercatat. Sisa kasbon ${item.saleNumber}: ${rupiah.format(Number(result.outstanding))}.`,
      )
      onClose()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="border-line bg-canvas mt-3 space-y-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="text-sm">
        Sisa kasbon: <strong>{rupiah.format(Number(item.outstanding))}</strong>
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-sm font-medium">
          Jumlah dibayar
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium">
          Cara bayar
          <select className="mt-1 block w-full" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Tunai</option>
            <option value="qris">QRIS</option>
            <option value="transfer">Transfer</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Tanggal bayar
          <input className="mt-1 block w-full" type="date" max={today()} value={paidDate} onChange={(e) => setPaidDate(e.target.value)} required />
          <span className="text-muted block text-xs font-normal">{longDate(paidDate)}</span>
        </label>
        <label className="block text-sm font-medium md:col-span-3">
          Catatan (boleh kosong)
          <input className="mt-1 block w-full" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>
      </div>
      {method === 'cash' && (
        <p className="text-muted text-sm">Uang tunai masuk ke laci, jadi Anda harus punya shift yang sedang terbuka.</p>
      )}
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan pembayaran'}
        </button>
        <button type="button" onClick={() => setAmount(item.outstanding)}>
          Isi sisa kasbon
        </button>
        <button type="button" onClick={onClose}>
          Batal
        </button>
      </div>
    </form>
  )
}

function DueDateForm({ item, onSaved, onClose }: FormProps) {
  const [dueDate, setDueDate] = useState(item.dueDate ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/receivables/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dueDate: dueDate || null }),
      })
      if (!response.ok) {
        setError(await errorText(response, 'Gagal menyimpan'))
        return
      }
      onSaved(dueDate ? `Jatuh tempo ${item.saleNumber} diubah.` : `Jatuh tempo ${item.saleNumber} dikosongkan.`)
      onClose()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="border-line bg-canvas mt-3 space-y-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label className="block text-sm font-medium">
        Jatuh tempo (kosongkan kalau tidak ada)
        <input className="mt-1 block w-full md:w-64" type="date" min={item.saleDate} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        <span className="text-muted block text-xs font-normal">{longDate(dueDate)}</span>
      </label>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan jatuh tempo'}
        </button>
        <button type="button" onClick={onClose}>
          Batal
        </button>
      </div>
    </form>
  )
}

function Receivables({ canEditDue }: { canEditDue: boolean }) {
  const [data, setData] = useState<Data | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [paying, setPaying] = useState<string | null>(null)
  const [editingDue, setEditingDue] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/receivables?status=${showAll ? 'all' : 'open'}`)
      if (!response.ok) throw new Error('API error')
      setData(await response.json())
      setError('')
    } catch {
      setError('Gagal memuat kasbon. Periksa apakah server berjalan.')
    }
  }, [showAll])

  useEffect(() => {
    void load()
  }, [load])

  async function loadDetail(id: string) {
    try {
      const response = await fetch(`/api/receivables/${id}`)
      if (response.ok) setDetail(await response.json())
    } catch {
      setError('Gagal memuat riwayat cicilan')
    }
  }

  async function toggleDetail(id: string) {
    if (openId === id) {
      setOpenId(null)
      setDetail(null)
      return
    }
    setOpenId(id)
    setDetail(null)
    await loadDetail(id)
  }

  async function saved(id: string, message: string) {
    setNotice(message)
    await load()
    if (openId === id) await loadDetail(id)
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Kasbon pelanggan</h1>

      <div className="border-line bg-surface flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border p-4">
        <p>
          Total sisa kasbon: <strong className="text-lg">{rupiah.format(Number(data?.totalOutstanding ?? 0))}</strong>
        </p>
        {data && data.overdueCount > 0 && <p className="text-danger font-medium">{data.overdueCount} kasbon lewat jatuh tempo</p>}
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Tampilkan yang sudah lunas
        </label>
      </div>

      {notice && (
        <p role="status" className="border-line bg-surface rounded-xl border p-3 font-medium">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {!data && !error && <p>Memuat...</p>}
      {data?.rows.length === 0 && <p className="text-muted">Tidak ada kasbon.</p>}

      {data && data.rows.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
          {data.rows.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1">
                  <p className="font-medium">
                    {row.customer} · {row.saleNumber}
                  </p>
                  <p className="text-muted text-sm">
                    Penjualan {row.saleDate} · jatuh tempo {row.dueDate ?? 'tidak ada'}
                    {row.overdue && <span className="text-danger ml-2 font-medium">terlambat</span>}
                  </p>
                  <p className="text-sm">
                    Kasbon {rupiah.format(Number(row.amount))} · dibayar {rupiah.format(Number(row.paid))} · sisa{' '}
                    <strong>{rupiah.format(Number(row.outstanding))}</strong> · {statusLabels[row.status]}
                  </p>
                </div>
                <div className="flex gap-2">
                  {row.status !== 'paid' && (
                    <button
                      className="text-sm"
                      onClick={() => {
                        setPaying(paying === row.id ? null : row.id)
                        setNotice('')
                      }}
                    >
                      Bayar
                    </button>
                  )}
                  {canEditDue && (
                    <button className="text-sm" onClick={() => setEditingDue(editingDue === row.id ? null : row.id)}>
                      Jatuh tempo
                    </button>
                  )}
                  <button className="text-sm" onClick={() => void toggleDetail(row.id)}>
                    {openId === row.id ? 'Tutup' : 'Riwayat'}
                  </button>
                </div>
              </div>

              {paying === row.id && (
                <PaymentForm item={row} onSaved={(m) => void saved(row.id, m)} onClose={() => setPaying(null)} />
              )}
              {editingDue === row.id && (
                <DueDateForm item={row} onSaved={(m) => void saved(row.id, m)} onClose={() => setEditingDue(null)} />
              )}

              {openId === row.id && (
                <div className="mt-3 text-sm">
                  {!detail && <p>Memuat...</p>}
                  {detail && detail.payments.length === 0 && <p className="text-muted">Belum ada cicilan.</p>}
                  {detail && detail.payments.length > 0 && (
                    <ul className="divide-line divide-y">
                      {detail.payments.map((payment) => (
                        <li key={payment.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                          <span>
                            {payment.paidDate} · {methodLabels[payment.method] ?? payment.method}
                            {payment.note && ` · ${payment.note}`}
                          </span>
                          <span className="text-muted">
                            <strong className="text-ink">{rupiah.format(Number(payment.amount))}</strong> · {payment.user}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default Receivables
