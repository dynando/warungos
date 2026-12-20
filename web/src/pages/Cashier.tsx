import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import ReceiptView from './ReceiptView'

type Unit = {
  id: string
  name: string
  factor: string
  isBase: boolean
  price: string | null
  priceTier: string | null
  barcodes: string[]
}
type Product = {
  id: string
  sku: string
  name: string
  baseUnit: string
  allowDecimalQty: boolean
  stockQty: string
  matchedUnitId: string | null
  units: Unit[]
}
type Customer = { id: string; name: string; tier: string; isActive: boolean }
type Line = {
  unitId: string
  productId: string
  sku: string
  name: string
  unitName: string
  baseUnit: string
  price: number
  factor: number
  stock: number
  allowDecimal: boolean
  mode: 'qty' | 'amount'
  qtyText: string
  amountText: string
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const number3 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

const decimals = (value: number, max: number) => Math.abs(value * 10 ** max - Math.round(value * 10 ** max)) < 1e-6

// What the cart can say about one line. The server calculates the final numbers.
function evaluate(line: Line) {
  if (line.mode === 'amount') {
    const amount = Number(line.amountText)
    if (!line.amountText.trim() || !(amount > 0) || !decimals(amount, 2)) return { error: 'Isi jumlah uang (maks. 2 desimal)' }
    const qty = Math.round((amount / line.price) * 1000) / 1000
    if (!(qty > 0)) return { error: 'Jumlah uang terlalu kecil' }
    return { qty, total: amount, error: '' }
  }
  const qty = Number(line.qtyText)
  if (!line.qtyText.trim() || !(qty > 0) || !decimals(qty, 3)) return { error: 'Jumlah tidak valid' }
  if (!line.allowDecimal && !Number.isInteger(qty)) return { error: 'Produk ini hanya boleh jumlah bulat' }
  // Whole cents with the same rounding as the server (half up)
  const totalCents = Math.floor((Math.round(qty * 1000) * Math.round(line.price * 100) + 500) / 1000)
  return { qty, total: totalCents / 100, error: '' }
}

// A random id for one checkout attempt (randomUUID needs a secure page, so keep a fallback)
function newRequestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// Text to whole cents; empty is 0, anything invalid is null
function toCents(text: string): number | null {
  if (!text.trim()) return 0
  const n = Number(text)
  if (!(n >= 0) || !decimals(n, 2)) return null
  return Math.round(n * 100)
}

type SaleResult = {
  id: string
  number: string
  total: string
  change: string
  receivable: { amount: string; dueDate: string | null } | null
  warnings: { name: string; stockAfter: string }[]
}

type PaymentProps = {
  totalCents: number
  items: { unitId: string; qty: number; amount?: number }[]
  customerId: string
  onCancel: () => void
  onSaved: (sale: SaleResult) => void
}

function Payment({ totalCents, items, customerId, onCancel, onSaved }: PaymentProps) {
  const [cash, setCash] = useState('')
  const [tendered, setTendered] = useState('')
  const [qris, setQris] = useState('')
  const [kasbon, setKasbon] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // One id per checkout attempt: sending it again returns the same sale instead of a second one
  const requestId = useRef(newRequestId())

  const cashC = toCents(cash)
  const qrisC = toCents(qris)
  const kasbonC = toCents(kasbon)
  const tenderedC = tendered.trim() ? toCents(tendered) : cashC
  const valid = cashC !== null && qrisC !== null && kasbonC !== null && tenderedC !== null
  const remaining = valid ? totalCents - cashC - qrisC - kasbonC : null
  const change = valid && cashC > 0 && tenderedC >= cashC ? tenderedC - cashC : 0

  let problem = ''
  if (!valid) problem = 'Ada jumlah yang tidak valid (maks. 2 desimal)'
  else if (remaining !== 0) problem = remaining! > 0 ? 'Pembayaran masih kurang' : 'Pembayaran melebihi total'
  else if (cashC > 0 && tenderedC < cashC) problem = 'Uang diterima kurang dari bagian tunai'
  else if (kasbonC > 0 && !customerId) problem = 'Kasbon harus memilih pelanggan'

  async function save() {
    if (problem || busy) return
    setBusy(true)
    setError('')
    const payments: { method: string; amount: number; tendered?: number }[] = []
    if (cashC! > 0) {
      payments.push({ method: 'cash', amount: cashC! / 100, ...(tendered.trim() ? { tendered: tenderedC! / 100 } : {}) })
    }
    if (qrisC! > 0) payments.push({ method: 'qris', amount: qrisC! / 100 })
    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: requestId.current,
          customerId: customerId || undefined,
          items,
          payments,
          kasbon: kasbonC! > 0 ? { amount: kasbonC! / 100, dueDate: dueDate || undefined } : undefined,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.error ?? data.message ?? 'Gagal menyimpan transaksi')
        return
      }
      onSaved(data)
    } catch {
      setError('Server tidak dapat dihubungi. Coba simpan lagi: transaksi tidak akan tercatat dua kali.')
    } finally {
      setBusy(false)
    }
  }

  const fill = (c: number, q: number, k: number) => {
    setCash(c ? String(c / 100) : '')
    setQris(q ? String(q / 100) : '')
    setKasbon(k ? String(k / 100) : '')
    setTendered('')
  }

  return (
    <div className="border-line bg-canvas space-y-3 rounded-xl border p-4">
      <p className="text-lg font-bold">Pembayaran: {rupiah.format(totalCents / 100)}</p>
      <div className="flex flex-wrap gap-2">
        <button className="text-sm" onClick={() => fill(totalCents, 0, 0)}>
          Semua tunai
        </button>
        <button className="text-sm" onClick={() => fill(0, totalCents, 0)}>
          Semua QRIS
        </button>
        <button className="text-sm" disabled={!customerId} onClick={() => fill(0, 0, totalCents)}>
          Semua kasbon
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Tunai (Rp)
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={cash} onChange={(e) => setCash(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Uang diterima (kosong = pas)
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={tendered} onChange={(e) => setTendered(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          QRIS (Rp)
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={qris} onChange={(e) => setQris(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Kasbon (Rp) {!customerId && <span className="text-muted">(pilih pelanggan dulu)</span>}
          <input className="mt-1 block w-full" type="number" min="0" step="any" disabled={!customerId} value={kasbon} onChange={(e) => setKasbon(e.target.value)} />
        </label>
        {kasbonC !== null && kasbonC > 0 && (
          <label className="block text-sm font-medium md:col-span-2">
            Jatuh tempo kasbon (boleh kosong)
            <input className="mt-1 block w-full md:w-64" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        )}
      </div>
      <p className="text-sm">
        Belum dibayar: <strong>{remaining === null ? '-' : rupiah.format(remaining / 100)}</strong>
        {change > 0 && (
          <>
            {' '}
            | Kembalian: <strong>{rupiah.format(change / 100)}</strong>
          </>
        )}
      </p>
      {(problem || error) && (
        <p role="alert" className="text-danger text-sm">
          {error || problem}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy || !!problem} onClick={save}>
          {busy ? 'Menyimpan...' : 'Simpan transaksi'}
        </button>
        <button disabled={busy} onClick={onCancel}>
          Batal
        </button>
      </div>
    </div>
  )
}

function Cashier() {
  const [shift, setShift] = useState<'loading' | 'open' | 'none'>('loading')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Product[]>([])
  const [searchError, setSearchError] = useState('')
  const [cart, setCart] = useState<Line[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [customerId, setCustomerId] = useState('')
  const [tierName, setTierName] = useState('')
  const [notice, setNotice] = useState('')
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState<SaleResult | null>(null)
  const [showReceipt, setShowReceipt] = useState(false)
  const cartRef = useRef<Line[]>([])
  cartRef.current = cart
  const searchId = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/shifts/current')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s) => setShift(s ? 'open' : 'none'))
      .catch(() => setShift('none'))
  }, [])

  const search = useCallback(async (q: string, customer: string) => {
    const id = ++searchId.current
    try {
      const response = await fetch(
        `/api/pos/products?q=${encodeURIComponent(q)}${customer ? `&customerId=${customer}` : ''}`,
      )
      if (!response.ok) throw new Error('API error')
      const data = await response.json()
      // Ignore an answer that arrives after a newer search
      if (id !== searchId.current) return null
      setTierName(data.tier.name)
      setResults(data.products)
      setSearchError('')
      return data.products as Product[]
    } catch {
      if (id === searchId.current) setSearchError('Gagal mencari produk')
      return null
    }
  }, [])

  useEffect(() => {
    if (shift !== 'open') return
    const timer = setTimeout(() => search(query.trim(), customerId), 250)
    return () => clearTimeout(timer)
  }, [query, customerId, shift, search])

  // The customers the cashier can choose from
  useEffect(() => {
    fetch('/api/customers')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((list: Customer[]) => setCustomers(list.filter((c) => c.isActive)))
      .catch(() => setSearchError('Gagal memuat daftar pelanggan'))
  }, [])

  // A different customer can mean a different price tier: refresh the prices in the cart
  useEffect(() => {
    const lines = cartRef.current
    if (lines.length === 0) return
    let cancelled = false
    ;(async () => {
      try {
        const prices = new Map<string, number>()
        for (const sku of new Set(lines.map((l) => l.sku))) {
          const response = await fetch(
            `/api/pos/products?q=${encodeURIComponent(sku)}${customerId ? `&customerId=${customerId}` : ''}`,
          )
          if (!response.ok) throw new Error('API error')
          const data = await response.json()
          for (const product of data.products as Product[]) {
            for (const unit of product.units) if (unit.price !== null) prices.set(unit.id, Number(unit.price))
          }
        }
        if (cancelled) return
        const changed = cartRef.current.some((l) => prices.has(l.unitId) && prices.get(l.unitId) !== l.price)
        setCart((current) => current.map((l) => (prices.has(l.unitId) ? { ...l, price: prices.get(l.unitId)! } : l)))
        setNotice(changed ? 'Harga di keranjang diperbarui mengikuti pelanggan yang dipilih.' : '')
      } catch {
        if (!cancelled) setNotice('Gagal memperbarui harga keranjang. Periksa koneksi, lalu pilih pelanggan lagi.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [customerId])

  function addUnit(product: Product, unit: Unit) {
    if (unit.price === null) return
    setCart((current) => {
      const index = current.findIndex((l) => l.unitId === unit.id && l.mode === 'qty')
      if (index >= 0) {
        return current.map((l, i) => (i === index ? { ...l, qtyText: String((Number(l.qtyText) || 0) + 1) } : l))
      }
      return [
        ...current,
        {
          unitId: unit.id,
          productId: product.id,
          sku: product.sku,
          name: product.name,
          unitName: unit.name,
          baseUnit: product.baseUnit,
          price: Number(unit.price),
          factor: Number(unit.factor),
          stock: Number(product.stockQty),
          allowDecimal: product.allowDecimalQty,
          mode: 'qty',
          qtyText: '1',
          amountText: '',
        },
      ]
    })
  }

  // Enter in the search box: an exact barcode adds its unit straight away
  async function onEnter() {
    const q = query.trim()
    if (!q) return
    const found = await search(q, customerId)
    const hit = found?.find((p) => p.matchedUnitId)
    const unit = hit?.units.find((u) => u.id === hit.matchedUnitId)
    if (hit && unit) {
      addUnit(hit, unit)
      setQuery('')
      inputRef.current?.focus()
    }
  }

  const update = (index: number, change: Partial<Line>) =>
    setCart((current) => current.map((l, i) => (i === index ? { ...l, ...change } : l)))

  const evaluated = cart.map(evaluate)
  const hasInvalid = evaluated.some((e) => e.error)
  const total = evaluated.reduce((sum, e) => sum + (e.error ? 0 : (e.total ?? 0)), 0)
  const totalCents = Math.round(total * 100)
  const items = cart.map((l, i) => ({
    unitId: l.unitId,
    qty: evaluated[i].qty ?? 0,
    ...(l.mode === 'amount' ? { amount: Number(l.amountText) } : {}),
  }))

  function saved(sale: SaleResult) {
    setDone(sale)
    setShowReceipt(false)
    setPaying(false)
    setCart([])
    setCustomerId('')
    setNotice('')
    search(query.trim(), '')
  }

  if (shift === 'loading') return <p className="text-muted">Memuat...</p>
  if (shift === 'none') {
    return (
      <div className="max-w-xl space-y-3">
        <h1 className="text-2xl font-bold">Kasir</h1>
        <p>Belum ada shift yang terbuka. Buka shift dulu sebelum berjualan.</p>
        <Link to="/shift" className="bg-primary inline-block rounded-lg px-4 py-2 font-semibold text-white">
          Buka halaman Shift
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Kasir</h1>
      <div className="border-line bg-surface flex flex-wrap items-center gap-3 rounded-xl border p-3">
        <label className="text-sm font-medium">
          Pelanggan{' '}
          <select className="ml-1" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Umum (tanpa pelanggan)</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.tier})
              </option>
            ))}
          </select>
        </label>
        <span className="text-sm">
          Harga: <strong>{tierName || '-'}</strong>
        </span>
        {notice && <span className="text-sm text-amber-700">{notice}</span>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3">
          <input
            ref={inputRef}
            autoFocus
            className="block w-full text-lg"
            placeholder="Cari nama, SKU, atau ketik/scan barcode lalu Enter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onEnter()
              }
            }}
          />
          {searchError && (
            <p role="alert" className="text-danger">
              {searchError}
            </p>
          )}
          {results.length === 0 && !searchError && <p className="text-muted">Produk tidak ditemukan.</p>}
          <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
            {results.map((product) => (
              <li key={product.id} className="px-4 py-3">
                <p className="font-medium">
                  {product.name} <span className="text-muted text-sm">{product.sku}</span>
                </p>
                <p className={`text-sm ${Number(product.stockQty) <= 0 ? 'text-danger' : 'text-muted'}`}>
                  Stok: {number3.format(Number(product.stockQty))} {product.baseUnit}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {product.units.map((unit) => (
                    <button
                      key={unit.id}
                      className="text-sm"
                      disabled={unit.price === null}
                      onClick={() => addUnit(product, unit)}
                    >
                      {unit.name} {unit.price === null ? '(belum ada harga)' : rupiah.format(Number(unit.price))}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3">
          {done && (
            <div className="border-line bg-surface space-y-1 rounded-xl border p-4">
              <p className="text-lg font-bold">Transaksi {done.number} tersimpan</p>
              <p>Total: {rupiah.format(Number(done.total))}</p>
              {Number(done.change) > 0 && (
                <p className="text-xl font-bold">Kembalian: {rupiah.format(Number(done.change))}</p>
              )}
              {done.receivable && (
                <p>
                  Kasbon: {rupiah.format(Number(done.receivable.amount))}
                  {done.receivable.dueDate && `, jatuh tempo ${done.receivable.dueDate}`}
                </p>
              )}
              {done.warnings.map((w) => (
                <p key={w.name} className="text-sm text-amber-700">
                  Stok {w.name} sekarang minus ({number3.format(Number(w.stockAfter))}). Periksa stok.
                </p>
              ))}
              <div className="mt-2 flex gap-2">
                <button className="text-sm" onClick={() => setShowReceipt(true)}>
                  Lihat struk
                </button>
                <button className="text-sm" onClick={() => setDone(null)}>
                  Transaksi baru
                </button>
              </div>
            </div>
          )}
          {done && showReceipt && <ReceiptView saleId={done.id} onClose={() => setShowReceipt(false)} />}
          <h2 className="text-lg font-bold">Keranjang</h2>
          {cart.length === 0 && <p className="text-muted">Keranjang masih kosong.</p>}
          <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
            {cart.map((line, index) => {
              const e = evaluated[index]
              const baseQty = e.error ? 0 : (e.qty ?? 0) * line.factor
              return (
                <li key={`${line.unitId}-${index}`} className="px-4 py-3">
                  <div className="flex items-start gap-2">
                    <div className="flex-1">
                      <p className="font-medium">
                        {line.name} <span className="text-muted text-sm">({line.unitName})</span>
                      </p>
                      <p className="text-muted text-sm">{rupiah.format(line.price)} per {line.unitName}</p>
                    </div>
                    <button className="text-sm" onClick={() => setCart((c) => c.filter((_, i) => i !== index))}>
                      Hapus
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {line.mode === 'qty' ? (
                      <label className="text-sm">
                        Jumlah{' '}
                        <input
                          className="w-28"
                          type="number"
                          min="0"
                          step={line.allowDecimal ? 'any' : '1'}
                          value={line.qtyText}
                          onChange={(ev) => update(index, { qtyText: ev.target.value })}
                        />
                      </label>
                    ) : (
                      <label className="text-sm">
                        Uang (Rp){' '}
                        <input
                          className="w-32"
                          type="number"
                          min="0"
                          step="any"
                          value={line.amountText}
                          onChange={(ev) => update(index, { amountText: ev.target.value })}
                        />
                      </label>
                    )}
                    {line.allowDecimal && (
                      <button
                        className="text-sm"
                        onClick={() =>
                          update(index, line.mode === 'qty' ? { mode: 'amount' } : { mode: 'qty', qtyText: e.error ? '1' : String(e.qty) })
                        }
                      >
                        {line.mode === 'qty' ? 'Jual per nominal' : 'Jual per jumlah'}
                      </button>
                    )}
                    <span className="ml-auto font-medium">{e.error ? '-' : rupiah.format(e.total ?? 0)}</span>
                  </div>
                  {line.mode === 'amount' && !e.error && (
                    <p className="text-muted text-sm">
                      = {number3.format(e.qty ?? 0)} {line.unitName}
                    </p>
                  )}
                  {e.error && (
                    <p role="alert" className="text-danger text-sm">
                      {e.error}
                    </p>
                  )}
                  {!e.error && baseQty > line.stock && (
                    <p className="text-sm text-amber-700">
                      Stok tercatat {number3.format(line.stock)} {line.baseUnit}. Penjualan ini akan membuat stok minus.
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="border-line bg-surface rounded-xl border p-4">
            <p className="text-lg">
              Total: <strong>{rupiah.format(total)}</strong>
            </p>
            {hasInvalid && <p className="text-danger text-sm">Perbaiki baris yang bertanda merah.</p>}
            <p className="text-muted text-sm">Harga akhir dihitung server saat transaksi disimpan.</p>
            {cart.length > 0 && !paying && (
              <button
                className="bg-primary mt-2 border-transparent font-semibold text-white"
                disabled={hasInvalid || totalCents <= 0}
                onClick={() => {
                  setDone(null)
                  setPaying(true)
                }}
              >
                Bayar
              </button>
            )}
            {cart.length > 0 && !paying && (
              <button className="mt-2 text-sm" onClick={() => window.confirm('Kosongkan keranjang?') && setCart([])}>
                Kosongkan keranjang
              </button>
            )}
          </div>
          {paying && (
            <Payment
              totalCents={totalCents}
              items={items}
              customerId={customerId}
              onCancel={() => setPaying(false)}
              onSaved={saved}
            />
          )}
        </section>
      </div>
    </div>
  )
}

export default Cashier
