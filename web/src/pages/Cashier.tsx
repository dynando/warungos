import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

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
type Line = {
  unitId: string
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
  return { qty, total: Math.round(qty * line.price * 100) / 100, error: '' }
}

function Cashier() {
  const [shift, setShift] = useState<'loading' | 'open' | 'none'>('loading')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Product[]>([])
  const [searchError, setSearchError] = useState('')
  const [cart, setCart] = useState<Line[]>([])
  const searchId = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/shifts/current')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s) => setShift(s ? 'open' : 'none'))
      .catch(() => setShift('none'))
  }, [])

  const search = useCallback(async (q: string) => {
    const id = ++searchId.current
    try {
      const response = await fetch(`/api/pos/products?q=${encodeURIComponent(q)}`)
      if (!response.ok) throw new Error('API error')
      const data = await response.json()
      // Ignore an answer that arrives after a newer search
      if (id !== searchId.current) return null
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
    const timer = setTimeout(() => search(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [query, shift, search])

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
    const found = await search(q)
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
            <p className="text-muted text-sm">Pembayaran dibuat di langkah berikutnya. Harga akhir dihitung server.</p>
            {cart.length > 0 && (
              <button className="mt-2 text-sm" onClick={() => window.confirm('Kosongkan keranjang?') && setCart([])}>
                Kosongkan keranjang
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

export default Cashier
