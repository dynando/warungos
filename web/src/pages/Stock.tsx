import { useEffect, useState } from 'react'
import StockCountForm from './StockCountForm'

type Unit = { id: string; name: string; factor: string; isBase: boolean }
type Product = {
  id: string
  sku: string
  name: string
  baseUnit: string
  stockQty: string
  isActive: boolean
  units: Unit[]
}
type Movement = {
  id: string
  type: string
  qty: string
  unitCost: string
  note: string | null
  username: string
  createdAt: string
}

const typeLabels: Record<string, string> = {
  opening: 'Stok awal',
  adjustment: 'Penyesuaian',
  damaged: 'Rusak',
  expired: 'Kedaluwarsa',
  purchase: 'Pembelian',
  sale: 'Penjualan',
  return: 'Retur',
  opname: 'Stok opname',
  reversal: 'Pembatalan',
}

const qtyFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short' })

function Stock() {
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [movements, setMovements] = useState<Movement[]>([])
  const [type, setType] = useState('opening')
  const [unitId, setUnitId] = useState('')
  const [qty, setQty] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const product = products.find((p) => p.id === productId)

  async function loadProducts() {
    const response = await fetch('/api/products')
    if (response.ok) setProducts(await response.json())
  }

  async function loadMovements(id: string) {
    if (!id) {
      setMovements([])
      return
    }
    const response = await fetch(`/api/products/${id}/movements`)
    if (response.ok) setMovements(await response.json())
  }

  useEffect(() => {
    void loadProducts()
  }, [])

  function chooseProduct(id: string) {
    setProductId(id)
    setError('')
    setMessage('')
    const chosen = products.find((p) => p.id === id)
    setUnitId(chosen?.units.find((u) => u.isBase)?.id ?? chosen?.units[0]?.id ?? '')
    void loadMovements(id)
  }

  async function save() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch(`/api/products/${productId}/stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          unitId,
          qty: Number(qty),
          ...(type === 'opening' && unitCost !== '' ? { unitCost: Number(unitCost) } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      })
      if (!response.ok) {
        const data: { error?: string; message?: string } = await response.json()
        setError(data.error ?? data.message ?? 'Gagal menyimpan')
        return
      }
      setMessage('Stok tersimpan')
      setQty('')
      setUnitCost('')
      setNote('')
      await loadProducts()
      await loadMovements(productId)
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Stok</h1>

      <label className="block text-sm font-medium">
        Produk
        <select className="mt-1 block w-full md:w-96" value={productId} onChange={(e) => chooseProduct(e.target.value)}>
          <option value="">Pilih produk...</option>
          {products
            .filter((p) => p.isActive)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} - {p.name}
              </option>
            ))}
        </select>
      </label>

      {product && (
        <>
          <p className="text-lg">
            Stok sekarang:{' '}
            <strong>
              {qtyFormat.format(Number(product.stockQty))} {product.baseUnit}
            </strong>
          </p>

          <form
            className="border-line bg-surface space-y-3 rounded-lg border p-4"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-sm font-medium">
                Jenis
                <select className="mt-1 block w-full" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="opening">Stok awal (menambah)</option>
                  <option value="adjustment">Penyesuaian (+ atau -)</option>
                  <option value="damaged">Rusak (mengurangi)</option>
                  <option value="expired">Kedaluwarsa (mengurangi)</option>
                </select>
              </label>
              <label className="block text-sm font-medium">
                Satuan
                <select className="mt-1 block w-full" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  {product.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (isi {qtyFormat.format(Number(u.factor))} {product.baseUnit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium">
                Jumlah {type === 'adjustment' && '(minus untuk mengurangi)'}
                <input className="mt-1 block w-full" type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required />
              </label>
              {type === 'opening' && (
                <label className="block text-sm font-medium">
                  Harga beli per satuan yang dipilih
                  <input className="mt-1 block w-full" type="number" min="0" step="any" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} required />
                </label>
              )}
              <label className="block text-sm font-medium md:col-span-2">
                Catatan {type === 'adjustment' ? '(wajib)' : '(boleh kosong)'}
                <input className="mt-1 block w-full" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} required={type === 'adjustment'} />
              </label>
            </div>
            {error && (
              <p role="alert" className="text-danger text-sm">
                {error}
              </p>
            )}
            {message && <p className="text-primary text-sm font-medium">{message}</p>}
            <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
              {busy ? 'Menyimpan...' : 'Simpan'}
            </button>
          </form>
          <StockCountForm
            key={product.id}
            product={product}
            onSaved={() => {
              void loadProducts()
              void loadMovements(product.id)
            }}
          />

          <section>
            <h2 className="mb-2 text-lg font-semibold">Riwayat (100 terakhir)</h2>
            <div className="border-line overflow-x-auto rounded-lg border bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-canvas text-muted">
                  <tr>
                    <th className="p-2">Waktu</th>
                    <th className="p-2">Jenis</th>
                    <th className="p-2 text-right">Jumlah ({product.baseUnit})</th>
                    <th className="p-2 text-right">Harga/{product.baseUnit}</th>
                    <th className="p-2">Catatan</th>
                    <th className="p-2">Oleh</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id} className="border-line border-t">
                      <td className="p-2">{dateFormat.format(new Date(m.createdAt))}</td>
                      <td className="p-2">{typeLabels[m.type] ?? m.type}</td>
                      <td className={`p-2 text-right ${Number(m.qty) < 0 ? 'text-danger' : ''}`}>{qtyFormat.format(Number(m.qty))}</td>
                      <td className="p-2 text-right">{rupiah.format(Number(m.unitCost))}</td>
                      <td className="p-2">{m.note ?? ''}</td>
                      <td className="p-2">{m.username}</td>
                    </tr>
                  ))}
                  {movements.length === 0 && (
                    <tr>
                      <td className="text-muted p-3" colSpan={6}>
                        Belum ada riwayat.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default Stock