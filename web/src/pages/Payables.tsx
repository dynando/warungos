import { useCallback, useEffect, useState } from 'react'

type Payable = {
  id: string
  purchaseNumber: string
  purchaseDate: string
  supplierName: string
  amount: string
  dueDate: string | null
  paid: string
  outstanding: string
  status: 'unpaid' | 'partial' | 'paid'
  overdue: boolean
}
type Payment = { id: string; amount: string; method: string; paidDate: string; note: string | null; username: string }
type Detail = Payable & { payments: Payment[] }

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const statusLabels = { unpaid: 'Belum dibayar', partial: 'Dicicil', paid: 'Lunas' }
const methodLabels: Record<string, string> = { cash: 'Tunai', transfer: 'Transfer' }

function today() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

type PaymentFormProps = { payable: Payable; onSaved: () => void; onClose: () => void }

function PaymentForm({ payable, onSaved, onClose }: PaymentFormProps) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [paidDate, setPaidDate] = useState(today())
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setError('')
    if (
      !window.confirm(
        `Catat pembayaran ${rupiah.format(Number(amount))} untuk ${payable.purchaseNumber}? Pembayaran tidak bisa diedit atau dihapus.`,
      )
    ) {
      return
    }
    setBusy(true)
    try {
      const response = await fetch(`/api/payables/${payable.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: Number(amount),
          method,
          paidDate,
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      })
      if (!response.ok) {
        const data: { message?: string } = await response.json()
        setError(data.message ?? 'Gagal menyimpan')
        return
      }
      onSaved()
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
        Sisa hutang: <strong>{rupiah.format(Number(payable.outstanding))}</strong>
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
            <option value="transfer">Transfer</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Tanggal bayar
          <input className="mt-1 block w-full" type="date" max={today()} value={paidDate} onChange={(e) => setPaidDate(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium md:col-span-3">
          Catatan (boleh kosong)
          <input className="mt-1 block w-full" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan pembayaran'}
        </button>
        <button type="button" onClick={() => setAmount(payable.outstanding)}>
          Isi sisa hutang
        </button>
        <button type="button" onClick={onClose}>
          Batal
        </button>
      </div>
    </form>
  )
}

function DueDateForm({ payable, onSaved, onClose }: PaymentFormProps) {
  const [dueDate, setDueDate] = useState(payable.dueDate ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/payables/${payable.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dueDate: dueDate || null }),
      })
      if (!response.ok) {
        const data: { message?: string } = await response.json()
        setError(data.message ?? 'Gagal menyimpan')
        return
      }
      onSaved()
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
        <input className="mt-1 block w-full md:w-64" type="date" min={payable.purchaseDate} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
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

function Payables() {
  const [rows, setRows] = useState<Payable[] | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')
  const [paying, setPaying] = useState<string | null>(null)
  const [editingDue, setEditingDue] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/payables?status=${showAll ? 'all' : 'open'}`)
      if (!response.ok) throw new Error('API error')
      setRows(await response.json())
      setError('')
    } catch {
      setError('Gagal memuat hutang. Periksa apakah server berjalan.')
    }
  }, [showAll])

  useEffect(() => {
    void load()
  }, [load])

  async function loadDetail(id: string) {
    try {
      const response = await fetch(`/api/payables/${id}`)
      if (response.ok) setDetail(await response.json())
    } catch {
      setError('Gagal memuat riwayat pembayaran')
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

  async function refresh(id: string) {
    await load()
    if (openId === id) await loadDetail(id)
  }

  // Display only: the server holds the real figures
  const totalOutstanding = (rows ?? []).reduce((sum, row) => sum + Number(row.outstanding), 0)
  const overdueCount = (rows ?? []).filter((row) => row.overdue).length

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Hutang pemasok</h1>

      <div className="border-line bg-surface flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border p-4">
        <p>
          Total sisa hutang: <strong className="text-lg">{rupiah.format(totalOutstanding)}</strong>
        </p>
        {overdueCount > 0 && <p className="text-danger font-medium">{overdueCount} hutang lewat jatuh tempo</p>}
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Tampilkan yang sudah lunas
        </label>
      </div>

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {!rows && !error && <p>Memuat...</p>}
      {rows?.length === 0 && <p className="text-muted">Tidak ada hutang.</p>}

      {rows && rows.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
          {rows.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1">
                  <p className="font-medium">
                    {row.purchaseNumber} · {row.supplierName}
                  </p>
                  <p className="text-muted text-sm">
                    Pembelian {row.purchaseDate} · jatuh tempo {row.dueDate ?? 'tidak ada'}
                    {row.overdue && <span className="text-danger ml-2 font-medium">terlambat</span>}
                  </p>
                  <p className="text-sm">
                    Hutang {rupiah.format(Number(row.amount))} · dibayar {rupiah.format(Number(row.paid))} · sisa{' '}
                    <strong>{rupiah.format(Number(row.outstanding))}</strong> · {statusLabels[row.status]}
                  </p>
                </div>
                <div className="flex gap-2">
                  {row.status !== 'paid' && (
                    <button className="text-sm" onClick={() => setPaying(paying === row.id ? null : row.id)}>
                      Bayar
                    </button>
                  )}
                  <button className="text-sm" onClick={() => setEditingDue(editingDue === row.id ? null : row.id)}>
                    Jatuh tempo
                  </button>
                  <button className="text-sm" onClick={() => void toggleDetail(row.id)}>
                    {openId === row.id ? 'Tutup' : 'Riwayat'}
                  </button>
                </div>
              </div>

              {paying === row.id && (
                <PaymentForm payable={row} onSaved={() => void refresh(row.id)} onClose={() => setPaying(null)} />
              )}
              {editingDue === row.id && (
                <DueDateForm payable={row} onSaved={() => void refresh(row.id)} onClose={() => setEditingDue(null)} />
              )}

              {openId === row.id && (
                <div className="mt-3 text-sm">
                  {!detail && <p>Memuat...</p>}
                  {detail && detail.payments.length === 0 && <p className="text-muted">Belum ada pembayaran.</p>}
                  {detail && detail.payments.length > 0 && (
                    <ul className="divide-line divide-y">
                      {detail.payments.map((payment) => (
                        <li key={payment.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                          <span>
                            {payment.paidDate} · {methodLabels[payment.method] ?? payment.method}
                            {payment.note && ` · ${payment.note}`}
                          </span>
                          <span className="text-muted">
                            <strong className="text-ink">{rupiah.format(Number(payment.amount))}</strong> · {payment.username}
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

export default Payables
