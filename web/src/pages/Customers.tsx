import { useCallback, useEffect, useState } from 'react'

type Tier = { id: string; name: string; isDefault: boolean }
type Customer = {
  id: string
  name: string
  phone: string | null
  address: string | null
  note: string | null
  priceTierId: string
  tier: string
  isActive: boolean
}

type FormProps = {
  tiers: Tier[]
  customer?: Customer
  onSaved: () => void
  onClose: () => void
}

function CustomerForm({ tiers, customer, onSaved, onClose }: FormProps) {
  const defaultTier = tiers.find((t) => t.isDefault)?.id ?? tiers[0]?.id ?? ''
  const [name, setName] = useState(customer?.name ?? '')
  const [phone, setPhone] = useState(customer?.phone ?? '')
  const [address, setAddress] = useState(customer?.address ?? '')
  const [note, setNote] = useState(customer?.note ?? '')
  const [priceTierId, setPriceTierId] = useState(customer?.priceTierId ?? defaultTier)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(customer ? `/api/customers/${customer.id}` : '/api/customers', {
        method: customer ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, address, note, priceTierId }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.error ?? data.message ?? 'Gagal menyimpan')
        return
      }
      onSaved()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="border-line bg-canvas mt-3 space-y-3 rounded-lg border p-3">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Nama
          <input className="mt-1 block w-full" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium">
          Tingkat harga
          <select className="mt-1 block w-full" value={priceTierId} onChange={(e) => setPriceTierId(e.target.value)}>
            {tiers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Telepon
          <input className="mt-1 block w-full" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Alamat
          <input className="mt-1 block w-full" value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <label className="block text-sm font-medium md:col-span-2">
          Catatan
          <input className="mt-1 block w-full" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan'}
        </button>
        <button type="button" onClick={onClose}>
          Batal
        </button>
      </div>
    </form>
  )
}

function Customers() {
  const [rows, setRows] = useState<Customer[] | null>(null)
  const [tiers, setTiers] = useState<Tier[]>([])
  const [error, setError] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [c, t] = await Promise.all([fetch('/api/customers'), fetch('/api/price-tiers')])
      if (!c.ok || !t.ok) throw new Error('API error')
      setRows(await c.json())
      setTiers(await t.json())
      setError('')
    } catch {
      setError('Gagal memuat data pelanggan')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function toggleActive(customer: Customer) {
    const next = !customer.isActive
    if (!next && !window.confirm(`Nonaktifkan ${customer.name}?`)) return
    try {
      const response = await fetch(`/api/customers/${customer.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: next }),
      })
      if (!response.ok) throw new Error('API error')
      await load()
    } catch {
      setError('Gagal mengubah status pelanggan')
    }
  }

  const visible = rows?.filter((r) => showInactive || r.isActive) ?? []

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Pelanggan</h1>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Tampilkan yang nonaktif
        </label>
        <button
          className="bg-primary border-transparent font-semibold text-white"
          onClick={() => {
            setAdding(!adding)
            setEditingId(null)
          }}
        >
          Tambah pelanggan
        </button>
      </div>

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      {adding && (
        <CustomerForm
          tiers={tiers}
          onSaved={() => {
            setAdding(false)
            load()
          }}
          onClose={() => setAdding(false)}
        />
      )}

      {rows && visible.length === 0 && <p className="text-muted">Belum ada pelanggan.</p>}

      {visible.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
          {visible.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1">
                  <p className="font-medium">
                    {row.name}
                    <span className="bg-canvas border-line ml-2 rounded border px-2 py-0.5 text-xs">{row.tier}</span>
                    {!row.isActive && <span className="text-muted ml-2 text-sm">(nonaktif)</span>}
                  </p>
                  <p className="text-muted text-sm">
                    {[row.phone, row.address, row.note].filter(Boolean).join(' | ') || 'Tanpa keterangan'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    className="text-sm"
                    onClick={() => {
                      setEditingId(editingId === row.id ? null : row.id)
                      setAdding(false)
                    }}
                  >
                    Ubah
                  </button>
                  <button className="text-sm" onClick={() => toggleActive(row)}>
                    {row.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                </div>
              </div>
              {editingId === row.id && (
                <CustomerForm
                  tiers={tiers}
                  customer={row}
                  onSaved={() => {
                    setEditingId(null)
                    load()
                  }}
                  onClose={() => setEditingId(null)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default Customers
