import { useCallback, useEffect, useState } from 'react'

type Category = { id: string; name: string; isActive: boolean }
type Row = {
  id: string
  expenseDate: string
  category: string
  amount: string
  method: string
  description: string
  user: string
  createdAt: string
  voidReason: string | null
  voidedAt: string | null
  status: 'completed' | 'cancelled'
}
type Data = { date: string; count: number; total: string; rows: Row[] }

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const time = new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const methodName: Record<string, string> = { cash: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }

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

function Expenses({ isOwner }: { isOwner: boolean }) {
  const [date, setDate] = useState(today())
  const [data, setData] = useState<Data | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [hasShift, setHasShift] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // The form
  const [categoryId, setCategoryId] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [expenseDate, setExpenseDate] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)

  // Cancelling (owner)
  const [voidId, setVoidId] = useState<string | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [voidError, setVoidError] = useState('')
  const [voiding, setVoiding] = useState(false)

  // Categories (owner)
  const [newCategory, setNewCategory] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [categoryBusy, setCategoryBusy] = useState(false)

  const loadList = useCallback(async () => {
    try {
      const response = await fetch(`/api/expenses?date=${date}`)
      if (!response.ok) throw new Error('API error')
      setData(await response.json())
      setError('')
    } catch {
      setError('Gagal memuat pengeluaran. Periksa apakah server berjalan.')
    }
  }, [date])

  const loadCategories = useCallback(async () => {
    try {
      const response = await fetch(`/api/expense-categories${isOwner ? '?all=true' : ''}`)
      if (!response.ok) throw new Error('API error')
      const list: Category[] = await response.json()
      setCategories(list)
      setCategoryId((current) => {
        if (current && list.some((c) => c.id === current && c.isActive)) return current
        const first = list.find((c) => c.isActive)
        return first ? first.id : ''
      })
    } catch {
      setError('Gagal memuat kategori pengeluaran')
    }
  }, [isOwner])

  const loadShift = useCallback(async () => {
    try {
      const response = await fetch('/api/shifts/current')
      if (!response.ok) throw new Error('API error')
      const shift: unknown = await response.json().catch(() => null)
      setHasShift(shift !== null && shift !== undefined)
    } catch {
      setHasShift(null)
    }
  }, [])

  useEffect(() => {
    void loadList()
  }, [loadList])

  useEffect(() => {
    void loadCategories()
    void loadShift()
  }, [loadCategories, loadShift])

  const activeCategories = categories.filter((c) => c.isActive)
  const cashWithoutShift = method === 'cash' && hasShift === false

  async function save() {
    if (saving) return
    setError('')
    setNotice('')
    const value = Number(amount)
    if (!categoryId) {
      setError('Pilih kategori')
      return
    }
    if (!(value > 0)) {
      setError('Isi jumlah pengeluaran')
      return
    }
    if (description.trim() === '') {
      setError('Isi keterangan pengeluaran')
      return
    }
    const categoryName = categories.find((c) => c.id === categoryId)?.name ?? ''
    if (
      !window.confirm(
        `Catat pengeluaran ${rupiah.format(value)} (${methodName[method]}) untuk ${categoryName}? Pengeluaran tidak bisa diedit atau dihapus, hanya bisa dibatalkan oleh owner.`,
      )
    ) {
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryId,
          amount: value,
          method,
          description: description.trim(),
          ...(method !== 'cash' && expenseDate ? { expenseDate } : {}),
        }),
      })
      if (!response.ok) {
        setError(await errorText(response, 'Gagal menyimpan pengeluaran'))
        return
      }
      setNotice(`Pengeluaran ${rupiah.format(value)} tercatat.`)
      const target = method !== 'cash' && expenseDate ? expenseDate : today()
      setAmount('')
      setDescription('')
      setExpenseDate('')
      if (target !== date) setDate(target)
      else await loadList()
      await loadShift()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setSaving(false)
    }
  }

  async function voidExpense(row: Row) {
    if (voiding) return
    if (voidReason.trim().length < 3) {
      setVoidError('Alasan minimal 3 huruf')
      return
    }
    if (!window.confirm(`Batalkan pengeluaran ${rupiah.format(Number(row.amount))} (${row.description})? Pembatalan tidak bisa diurungkan.`)) {
      return
    }
    setVoiding(true)
    setVoidError('')
    try {
      const response = await fetch(`/api/expenses/${row.id}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: voidReason.trim() }),
      })
      if (!response.ok) {
        setVoidError(await errorText(response, 'Gagal membatalkan pengeluaran'))
        return
      }
      const result: { cashReturned: boolean } = await response.json()
      setNotice(
        `Pengeluaran dibatalkan.` +
          (result.cashReturned ? ` Uang tunai ${rupiah.format(Number(row.amount))} dihitung kembali masuk ke laci kas.` : ''),
      )
      setVoidId(null)
      setVoidReason('')
      await loadList()
      await loadShift()
    } catch {
      setVoidError('Server tidak dapat dihubungi')
    } finally {
      setVoiding(false)
    }
  }

  async function addCategory() {
    if (categoryBusy) return
    setCategoryError('')
    if (newCategory.trim() === '') {
      setCategoryError('Isi nama kategori')
      return
    }
    setCategoryBusy(true)
    try {
      const response = await fetch('/api/expense-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCategory.trim() }),
      })
      if (!response.ok) {
        setCategoryError(await errorText(response, 'Gagal menyimpan kategori'))
        return
      }
      setNewCategory('')
      await loadCategories()
    } catch {
      setCategoryError('Server tidak dapat dihubungi')
    } finally {
      setCategoryBusy(false)
    }
  }

  async function updateCategory(id: string, changes: { name?: string; isActive?: boolean }) {
    if (categoryBusy) return
    setCategoryError('')
    setCategoryBusy(true)
    try {
      const response = await fetch(`/api/expense-categories/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      })
      if (!response.ok) {
        setCategoryError(await errorText(response, 'Gagal menyimpan kategori'))
        return
      }
      setEditingId(null)
      await loadCategories()
      await loadList()
    } catch {
      setCategoryError('Server tidak dapat dihubungi')
    } finally {
      setCategoryBusy(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Pengeluaran</h1>

      <form
        className="border-line bg-surface space-y-3 rounded-xl border p-4"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <h2 className="text-lg font-bold">Catat pengeluaran</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-sm font-medium">
            Kategori
            <select className="mt-1 block w-full" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Jumlah (Rp)
            <input className="mt-1 block w-full" type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          {isOwner ? (
            <label className="block text-sm font-medium">
              Cara bayar
              <select className="mt-1 block w-full" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Tunai (dari laci kas)</option>
                <option value="transfer">Transfer</option>
                <option value="qris">QRIS</option>
              </select>
            </label>
          ) : (
            <p className="text-sm font-medium">
              Cara bayar
              <span className="mt-1 block font-normal">Tunai (diambil dari laci kas)</span>
            </p>
          )}
          {isOwner && method !== 'cash' && (
            <label className="block text-sm font-medium">
              Tanggal (kosongkan untuk hari ini)
              <input className="mt-1 block w-full" type="date" max={today()} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
              <span className="text-muted block text-xs font-normal">{longDate(expenseDate)}</span>
            </label>
          )}
          <label className="block text-sm font-medium md:col-span-3">
            Keterangan
            <input className="mt-1 block w-full" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </div>
        {cashWithoutShift && (
          <p role="alert" className="text-danger text-sm">
            Anda belum punya shift yang terbuka. Buka shift di menu Shift dulu untuk mencatat pengeluaran tunai.
          </p>
        )}
        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm font-medium">
            {notice}
          </p>
        )}
        <button className="bg-primary border-transparent font-semibold text-white" disabled={saving || cashWithoutShift}>
          {saving ? 'Menyimpan...' : 'Simpan pengeluaran'}
        </button>
      </form>

      <div className="border-line bg-surface flex flex-wrap items-center gap-3 rounded-xl border p-4">
        <label className="text-sm font-medium">
          Tanggal{' '}
          <input className="ml-1" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} />
        </label>
        <span className="text-sm">{longDate(date)}</span>
        {data && (
          <span className="ml-auto text-sm">
            {data.count} pengeluaran, total <strong>{rupiah.format(Number(data.total))}</strong>
          </span>
        )}
      </div>

      {!data && !error && <p>Memuat...</p>}
      {data && data.rows.length === 0 && <p className="text-muted">Tidak ada pengeluaran pada tanggal ini.</p>}

      {data && data.rows.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
          {data.rows.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1">
                  <p className="font-medium">
                    {row.category} <span className="text-muted text-sm">{time.format(new Date(row.createdAt))}</span>
                    {row.status === 'cancelled' && <span className="text-danger ml-2 text-sm font-medium">dibatalkan</span>}
                  </p>
                  <p className="text-sm">{row.description}</p>
                  <p className="text-muted text-sm">
                    {methodName[row.method] ?? row.method} · dicatat oleh {row.user}
                    {row.status === 'cancelled' && row.voidReason ? ` · alasan batal: ${row.voidReason}` : ''}
                  </p>
                </div>
                <p className={row.status === 'cancelled' ? 'text-muted font-medium line-through' : 'font-medium'}>
                  {rupiah.format(Number(row.amount))}
                </p>
                {isOwner && row.status === 'completed' && (
                  <button
                    className="text-sm"
                    onClick={() => {
                      setVoidId(voidId === row.id ? null : row.id)
                      setVoidReason('')
                      setVoidError('')
                      setNotice('')
                    }}
                  >
                    Batalkan
                  </button>
                )}
              </div>
              {voidId === row.id && (
                <div className="border-line bg-canvas mt-3 space-y-2 rounded-lg border p-3">
                  <p className="text-sm">
                    Pengeluaran ini dibatalkan, bukan dihapus. Kalau tunai, uangnya dihitung kembali masuk ke laci kas (butuh shift yang terbuka). Pembatalan tidak bisa diurungkan.
                  </p>
                  <label className="block text-sm font-medium">
                    Alasan pembatalan
                    <input className="mt-1 block w-full" value={voidReason} maxLength={200} onChange={(e) => setVoidReason(e.target.value)} />
                  </label>
                  {voidError && (
                    <p role="alert" className="text-danger text-sm">
                      {voidError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button className="bg-primary border-transparent font-semibold text-white" disabled={voiding} onClick={() => void voidExpense(row)}>
                      {voiding ? 'Memproses...' : 'Batalkan pengeluaran'}
                    </button>
                    <button disabled={voiding} onClick={() => setVoidId(null)}>
                      Tidak jadi
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {isOwner && (
        <div className="border-line bg-surface space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-bold">Kategori pengeluaran</h2>
          <ul className="divide-line divide-y">
            {categories.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                {editingId === c.id ? (
                  <>
                    <input className="flex-1" value={editName} maxLength={60} onChange={(e) => setEditName(e.target.value)} />
                    <button
                      className="bg-primary border-transparent text-sm font-semibold text-white"
                      disabled={categoryBusy}
                      onClick={() => void updateCategory(c.id, { name: editName })}
                    >
                      Simpan
                    </button>
                    <button className="text-sm" onClick={() => setEditingId(null)}>
                      Batal
                    </button>
                  </>
                ) : (
                  <>
                    <span className="flex-1">
                      {c.name}
                      {!c.isActive && <span className="text-muted ml-2 text-sm">nonaktif</span>}
                    </span>
                    <button
                      className="text-sm"
                      onClick={() => {
                        setEditingId(c.id)
                        setEditName(c.name)
                        setCategoryError('')
                      }}
                    >
                      Ganti nama
                    </button>
                    <button className="text-sm" disabled={categoryBusy} onClick={() => void updateCategory(c.id, { isActive: !c.isActive })}>
                      {c.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <input
              className="flex-1"
              placeholder="Nama kategori baru"
              value={newCategory}
              maxLength={60}
              onChange={(e) => setNewCategory(e.target.value)}
            />
            <button className="bg-primary border-transparent font-semibold text-white" disabled={categoryBusy} onClick={() => void addCategory()}>
              Tambah kategori
            </button>
          </div>
          {categoryError && (
            <p role="alert" className="text-danger text-sm">
              {categoryError}
            </p>
          )}
          <p className="text-muted text-sm">
            Kategori yang sudah pernah dipakai tidak dihapus, hanya dinonaktifkan supaya riwayat tetap utuh.
          </p>
        </div>
      )}
    </div>
  )
}

export default Expenses
