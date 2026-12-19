import { useCallback, useEffect, useState } from 'react'

type Supplier = { id: string; name: string; phone: string | null; note: string | null; isActive: boolean }
type Values = { name: string; phone: string; note: string }

// Returns an error message, or null when saved
async function send(url: string, method: 'POST' | 'PATCH', body: unknown): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      const data: { message?: string } = await response.json()
      return data.message ?? 'Gagal menyimpan'
    }
    return null
  } catch {
    return 'Server tidak dapat dihubungi'
  }
}

type FormProps = {
  initial: Values
  submitLabel: string
  onSubmit: (values: Values) => Promise<string | null>
  onCancel?: () => void
}

function SupplierForm({ initial, submitLabel, onSubmit, onCancel }: FormProps) {
  const [values, setValues] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError('')
    const message = await onSubmit(values)
    setBusy(false)
    if (message) setError(message)
    else if (!onCancel) setValues(initial)
  }

  return (
    <form
      className="border-line bg-canvas space-y-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Nama pemasok
          <input
            className="mt-1 block w-full"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
            maxLength={100}
            required
          />
        </label>
        <label className="block text-sm font-medium">
          Telepon (boleh kosong)
          <input
            className="mt-1 block w-full"
            value={values.phone}
            onChange={(e) => setValues({ ...values, phone: e.target.value })}
            maxLength={30}
          />
        </label>
        <label className="block text-sm font-medium md:col-span-2">
          Catatan (boleh kosong)
          <input
            className="mt-1 block w-full"
            value={values.note}
            onChange={(e) => setValues({ ...values, note: e.target.value })}
            maxLength={200}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Batal
          </button>
        )}
      </div>
    </form>
  )
}

const emptyValues: Values = { name: '', phone: '', note: '' }

function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/suppliers')
      if (!response.ok) throw new Error('API error')
      setSuppliers(await response.json())
    } catch {
      setError('Gagal memuat pemasok')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function add(values: Values) {
    const message = await send('/api/suppliers', 'POST', values)
    if (!message) await load()
    return message
  }

  async function edit(id: string, values: Values) {
    const message = await send(`/api/suppliers/${id}`, 'PATCH', values)
    if (!message) {
      setEditing(null)
      await load()
    }
    return message
  }

  async function toggle(supplier: Supplier) {
    setError('')
    const message = await send(`/api/suppliers/${supplier.id}`, 'PATCH', { isActive: !supplier.isActive })
    if (message) setError(message)
    else await load()
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Pemasok</h1>

      <SupplierForm initial={emptyValues} submitLabel="Tambah pemasok" onSubmit={add} />

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {!suppliers && !error && <p>Memuat...</p>}
      {suppliers?.length === 0 && <p className="text-muted">Belum ada pemasok.</p>}

      {suppliers && suppliers.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
          {suppliers.map((supplier) => (
            <li key={supplier.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1">
                  <p className={`font-medium ${supplier.isActive ? '' : 'text-muted line-through'}`}>{supplier.name}</p>
                  <p className="text-muted text-sm">
                    {[supplier.phone, supplier.note].filter(Boolean).join(' · ') || 'Tanpa telepon dan catatan'}
                  </p>
                </div>
                <button className="text-sm" onClick={() => setEditing(supplier.id)}>
                  Ubah
                </button>
                <button className="text-sm" onClick={() => void toggle(supplier)}>
                  {supplier.isActive ? 'Arsipkan' : 'Aktifkan'}
                </button>
              </div>
              {editing === supplier.id && (
                <div className="mt-3">
                  <SupplierForm
                    initial={{ name: supplier.name, phone: supplier.phone ?? '', note: supplier.note ?? '' }}
                    submitLabel="Simpan perubahan"
                    onSubmit={(values) => edit(supplier.id, values)}
                    onCancel={() => setEditing(null)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default Suppliers