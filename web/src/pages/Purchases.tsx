import { useCallback, useEffect, useState } from 'react'

type Unit = { id: string; name: string; factor: string; isBase: boolean }
type Product = { id: string; sku: string; name: string; baseUnit: string; isActive: boolean; units: Unit[] }
type Supplier = { id: string; name: string; isActive: boolean }
type PurchaseRow = {
  id: string
  number: string
  purchaseDate: string
  supplierName: string
  supplierInvoice: string | null
  paymentType: string
  total: string
  status: string
}
type PurchaseItem = {
  id: string
  productName: string
  unitName: string
  baseUnit: string
  qty: string
  factor: string
  unitCost: string
  lineTotal: string
  costPerBase: string
}
type PurchaseDetail = PurchaseRow & { note: string | null; username: string; items: PurchaseItem[] }
type Line = { productId: string; unitId: string; qty: string; factor: string; unitCost: string }

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const quantity = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

const emptyLine: Line = { productId: '', unitId: '', qty: '', factor: '', unitCost: '' }

function today() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Goods are usually bought in the biggest unit (for example karung)
function defaultUnit(product: Product): Unit {
  return product.units.reduce((best, unit) => (Number(unit.factor) > Number(best.factor) ? unit : best), product.units[0])
}

function Purchases() {
  const [products, setProducts] = useState<Product[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [purchases, setPurchases] = useState<PurchaseRow[] | null>(null)
  const [supplierId, setSupplierId] = useState('')
  const [date, setDate] = useState(today())
  const [invoice, setInvoice] = useState('')
  const [paymentType, setPaymentType] = useState<'cash' | 'credit'>('cash')
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [lines, setLines] = useState<Line[]>([emptyLine])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<PurchaseDetail | null>(null)

  const load = useCallback(async () => {
    try {
      const [productResponse, supplierResponse, purchaseResponse] = await Promise.all([
        fetch('/api/products'),
        fetch('/api/suppliers'),
        fetch('/api/purchases'),
      ])
      if (!productResponse.ok || !supplierResponse.ok || !purchaseResponse.ok) throw new Error('API error')
      const allProducts: Product[] = await productResponse.json()
      const allSuppliers: Supplier[] = await supplierResponse.json()
      setProducts(allProducts.filter((p) => p.isActive))
      setSuppliers(allSuppliers.filter((s) => s.isActive))
      setPurchases(await purchaseResponse.json())
    } catch {
      setError('Gagal memuat data. Periksa apakah server berjalan.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function changeLine(index: number, change: Partial<Line>) {
    setLines(lines.map((line, i) => (i === index ? { ...line, ...change } : line)))
  }

  function chooseProduct(index: number, productId: string) {
    const product = products.find((p) => p.id === productId)
    if (!product) {
      changeLine(index, { productId: '', unitId: '', factor: '' })
      return
    }
    const unit = defaultUnit(product)
    changeLine(index, { productId, unitId: unit.id, factor: String(Number(unit.factor)) })
  }

  function chooseUnit(index: number, unitId: string) {
    const product = products.find((p) => p.id === lines[index].productId)
    const unit = product?.units.find((u) => u.id === unitId)
    if (unit) changeLine(index, { unitId, factor: String(Number(unit.factor)) })
  }

  // Preview only: the server does the real calculation
  function info(line: Line) {
    const product = products.find((p) => p.id === line.productId)
    const unit = product?.units.find((u) => u.id === line.unitId)
    const qty = Number(line.qty)
    const factor = Number(line.factor)
    const cost = Number(line.unitCost)
    const ready = !!product && !!unit && line.qty !== '' && line.unitCost !== '' && factor > 0
    return {
      product,
      unit,
      ready,
      subtotal: ready ? qty * cost : 0,
      baseQty: ready ? qty * factor : 0,
      costPerBase: ready ? cost / factor : 0,
    }
  }

  const total = lines.reduce((sum, line) => sum + info(line).subtotal, 0)

  async function save() {
    setError('')
    setMessage('')
    const supplierName = suppliers.find((s) => s.id === supplierId)?.name ?? ''
    const kind = paymentType === 'credit' ? 'tempo (hutang)' : 'tunai'
    if (
      !window.confirm(
        `Simpan pembelian ${kind} dari ${supplierName} senilai ${rupiah.format(total)}? Setelah disimpan, pembelian tidak bisa diedit atau dihapus.`,
      )
    ) {
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId,
          purchaseDate: date,
          paymentType,
          ...(paymentType === 'credit' && dueDate ? { dueDate } : {}),
          ...(invoice.trim() ? { supplierInvoice: invoice.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          items: lines.map((line) => {
            const { unit } = info(line)
            // Only send the size when it differs from the unit's default
            const changed = unit && !unit.isBase && Number(line.factor) !== Number(unit.factor)
            return {
              unitId: line.unitId,
              qty: Number(line.qty),
              unitCost: Number(line.unitCost),
              ...(changed ? { factor: Number(line.factor) } : {}),
            }
          }),
        }),
      })
      const data: { message?: string; number?: string; total?: string } = await response.json()
      if (!response.ok) {
        setError(data.message ?? 'Gagal menyimpan')
        return
      }
      setMessage(
        `Pembelian ${data.number} tersimpan, total ${rupiah.format(Number(data.total))}` +
          (paymentType === 'credit' ? '. Hutangnya ada di halaman Hutang.' : ''),
      )
      setLines([emptyLine])
      setInvoice('')
      setNote('')
      setDueDate('')
      setPaymentType('cash')
      await load()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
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
    try {
      const response = await fetch(`/api/purchases/${id}`)
      if (response.ok) setDetail(await response.json())
    } catch {
      setError('Gagal memuat detail pembelian')
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">Pembelian</h1>

      <form
        className="border-line bg-surface space-y-4 rounded-lg border p-4"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <h2 className="text-lg font-semibold">Pembelian baru</h2>

        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-sm font-medium">
            Pemasok
            <select className="mt-1 block w-full" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
              <option value="">Pilih pemasok...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Tanggal
            <input className="mt-1 block w-full" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="block text-sm font-medium">
            Nomor faktur pemasok (boleh kosong)
            <input className="mt-1 block w-full" value={invoice} onChange={(e) => setInvoice(e.target.value)} maxLength={50} />
          </label>
          <label className="block text-sm font-medium">
            Pembayaran
            <select className="mt-1 block w-full" value={paymentType} onChange={(e) => setPaymentType(e.target.value === 'credit' ? 'credit' : 'cash')}>
              <option value="cash">Tunai (dibayar sekarang)</option>
              <option value="credit">Tempo (hutang, dibayar nanti)</option>
            </select>
          </label>
          {paymentType === 'credit' && (
            <label className="block text-sm font-medium">
              Jatuh tempo (boleh kosong)
              <input className="mt-1 block w-full" type="date" min={date} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
          )}
        </div>

        <div className="space-y-3">
          {lines.map((line, index) => {
            const { product, unit, ready, subtotal, baseQty, costPerBase } = info(line)
            return (
              <div key={index} className="border-line bg-canvas space-y-2 rounded-lg border p-3">
                <div className="grid gap-2 md:grid-cols-5">
                  <label className="block text-sm font-medium md:col-span-2">
                    Produk
                    <select className="mt-1 block w-full" value={line.productId} onChange={(e) => chooseProduct(index, e.target.value)} required>
                      <option value="">Pilih produk...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} - {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Satuan
                    <select className="mt-1 block w-full" value={line.unitId} onChange={(e) => chooseUnit(index, e.target.value)} disabled={!product} required>
                      {product?.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Jumlah
                    <input className="mt-1 block w-full" type="number" min="0" step="any" value={line.qty} onChange={(e) => changeLine(index, { qty: e.target.value })} required />
                  </label>
                  <label className="block text-sm font-medium">
                    Harga per satuan
                    <input className="mt-1 block w-full" type="number" min="0" step="any" value={line.unitCost} onChange={(e) => changeLine(index, { unitCost: e.target.value })} required />
                  </label>
                </div>

                {product && unit && (
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="block text-sm font-medium">
                      Isi per {unit.name} ({product.baseUnit})
                      <input
                        className="mt-1 block w-32"
                        type="number"
                        min="0"
                        step="any"
                        value={line.factor}
                        onChange={(e) => changeLine(index, { factor: e.target.value })}
                        disabled={unit.isBase}
                        required
                      />
                    </label>
                    {ready && (
                      <p className="text-muted text-sm">
                        Masuk stok {quantity.format(baseQty)} {product.baseUnit} · {rupiah.format(costPerBase)} per {product.baseUnit} · subtotal{' '}
                        <strong className="text-ink">{rupiah.format(subtotal)}</strong>
                      </p>
                    )}
                    {lines.length > 1 && (
                      <button type="button" className="ml-auto px-2 py-1 text-xs" onClick={() => setLines(lines.filter((_, i) => i !== index))}>
                        Hapus baris
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          <button type="button" className="text-sm" onClick={() => setLines([...lines, emptyLine])}>
            Tambah baris barang
          </button>
        </div>

        <label className="block text-sm font-medium">
          Catatan (boleh kosong)
          <input className="mt-1 block w-full" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>

        <p className="text-lg">
          Total: <strong>{rupiah.format(total)}</strong>
        </p>

        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
        {message && <p className="text-primary text-sm font-medium">{message}</p>}

        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan pembelian'}
        </button>
      </form>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Riwayat pembelian (100 terakhir)</h2>
        {!purchases && !error && <p>Memuat...</p>}
        {purchases?.length === 0 && <p className="text-muted">Belum ada pembelian.</p>}
        {purchases && purchases.length > 0 && (
          <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
            {purchases.map((purchase) => (
              <li key={purchase.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1">
                    <p className="font-medium">
                      {purchase.number} · {purchase.supplierName}
                    </p>
                    <p className="text-muted text-sm">
                      {purchase.purchaseDate}
                      {purchase.supplierInvoice && ` · Faktur ${purchase.supplierInvoice}`}
                      {purchase.paymentType === 'credit' && ' · tempo'}
                      {purchase.status !== 'received' && ' · dibatalkan'}
                    </p>
                  </div>
                  <p className="font-medium">{rupiah.format(Number(purchase.total))}</p>
                  <button className="text-sm" onClick={() => void toggleDetail(purchase.id)}>
                    {openId === purchase.id ? 'Tutup' : 'Lihat'}
                  </button>
                </div>
                {openId === purchase.id && (
                  <div className="mt-3 text-sm">
                    {!detail && <p>Memuat...</p>}
                    {detail && (
                      <>
                        {detail.items.length === 0 && <p className="text-muted">Tidak ada baris barang.</p>}
                        <ul className="divide-line divide-y">
                          {detail.items.map((item) => (
                            <li key={item.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                              <span>
                                {item.productName}: {quantity.format(Number(item.qty))} {item.unitName} (isi {quantity.format(Number(item.factor))} {item.baseUnit})
                              </span>
                              <span className="text-muted">
                                {rupiah.format(Number(item.unitCost))} per {item.unitName} · {rupiah.format(Number(item.costPerBase))} per {item.baseUnit} ·{' '}
                                <strong className="text-ink">{rupiah.format(Number(item.lineTotal))}</strong>
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="text-muted mt-2">
                          Dicatat oleh {detail.username}
                          {detail.note && ` · ${detail.note}`}
                        </p>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export default Purchases
