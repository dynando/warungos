import BarcodeEditor from './BarcodeEditor'
import { useCallback, useEffect, useState } from 'react'
import AddUnitForm from './AddUnitForm'
import RenameUnitForm from './RenameUnitForm'

type Unit = {
  id: string
  name: string
  factor: string
  isBase: boolean
  prices: Record<string, string>
  barcodes: string[]
}

type Product = {
  id: string
  sku: string
  name: string
  categoryId: string | null
  baseUnit: string
  allowDecimalQty: boolean
  stockQty: string
  minStock: string
  isActive: boolean
  units: Unit[]
}

type Category = { id: string; name: string; isActive: boolean }

type UnitForm = {
  name: string
  factor: string
  retailPrice: string
  wholesalePrice: string
  barcodes: string
}

const emptyUnit: UnitForm = { name: '', factor: '', retailPrice: '', wholesalePrice: '', barcodes: '' }
const baseUnitForm: UnitForm = { ...emptyUnit, factor: '1' }

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})
const quantity = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

// Sends a change to the API. Returns an error message, or null when it worked
async function send(url: string, method: 'PATCH' | 'PUT', payload: unknown): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (response.ok) return null
    const data: { message?: string } = await response.json()
    return data.message ?? 'Gagal menyimpan'
  } catch {
    return 'Server tidak dapat dihubungi'
  }
}

type EditorProps = { onDone: (saved: boolean) => void }

function ProductEditor({ product, categories, onDone }: EditorProps & { product: Product; categories: Category[] }) {
  const [sku, setSku] = useState(product.sku)
  const [name, setName] = useState(product.name)
  const [categoryId, setCategoryId] = useState(product.categoryId ?? '')
  const [minStock, setMinStock] = useState(String(Number(product.minStock)))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    const message = await send(`/api/products/${product.id}`, 'PATCH', {
      sku,
      name,
      categoryId: categoryId || null,
      minStock: Number(minStock || 0),
    })
    setBusy(false)
    if (message) setError(message)
    else onDone(true)
  }

  return (
    <form
      className="border-line bg-canvas mt-3 space-y-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          SKU
          <input className="mt-1 block w-full" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={40} required />
        </label>
        <label className="block text-sm font-medium">
          Nama produk
          <input className="mt-1 block w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
        <label className="block text-sm font-medium">
          Kategori
          <select
            className="border-line bg-surface mt-1 block w-full rounded-lg border px-3 py-2"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">Tanpa kategori</option>
            {categories
              .filter((category) => category.isActive || category.id === product.categoryId)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Stok minimum ({product.baseUnit})
          <input
            className="mt-1 block w-full"
            type="number"
            min="0"
            step="any"
            value={minStock}
            onChange={(e) => setMinStock(e.target.value)}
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
          {busy ? 'Menyimpan...' : 'Simpan'}
        </button>
        <button type="button" onClick={() => onDone(false)}>
          Batal
        </button>
      </div>
    </form>
  )
}

function PriceEditor({ unit, onDone }: EditorProps & { unit: Unit }) {
  const [retail, setRetail] = useState(unit.prices.Eceran ? String(Number(unit.prices.Eceran)) : '')
  const [wholesale, setWholesale] = useState(unit.prices.Grosir ? String(Number(unit.prices.Grosir)) : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    if (retail === '' && wholesale === '') {
      setError('Isi minimal satu harga')
      return
    }
    setBusy(true)
    setError('')
    const message = await send(`/api/product-units/${unit.id}/prices`, 'PUT', {
      ...(retail !== '' ? { retailPrice: Number(retail) } : {}),
      ...(wholesale !== '' ? { wholesalePrice: Number(wholesale) } : {}),
    })
    setBusy(false)
    if (message) setError(message)
    else onDone(true)
  }

  return (
    <form
      className="border-line bg-canvas mt-2 space-y-2 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Harga eceran
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={retail} onChange={(e) => setRetail(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Harga grosir
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={wholesale} onChange={(e) => setWholesale(e.target.value)} />
        </label>
      </div>
      <p className="text-muted text-sm">
        Harga grosir yang sudah ada hanya bisa diganti, tidak bisa dikosongkan. Setiap perubahan tercatat di riwayat harga.
      </p>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan harga'}
        </button>
        <button type="button" onClick={() => onDone(false)}>
          Batal
        </button>
      </div>
    </form>
  )
}

function Products({ canManage }: { canManage: boolean }) {
  const [products, setProducts] = useState<Product[] | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editingProduct, setEditingProduct] = useState<string | null>(null)
  const [editingUnit, setEditingUnit] = useState<string | null>(null)
  const [editingBarcodes, setEditingBarcodes] = useState<string | null>(null)
  const [addingUnit, setAddingUnit] = useState<string | null>(null)
  const [renamingUnit, setRenamingUnit] = useState<string | null>(null)

  const [sku, setSku] = useState('')
  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [allowDecimalQty, setAllowDecimalQty] = useState(false)
  const [minStock, setMinStock] = useState('')
  const [units, setUnits] = useState<UnitForm[]>([baseUnitForm])

  const load = useCallback(async () => {
    try {
      const [productResponse, categoryResponse] = await Promise.all([
        fetch('/api/products'),
        fetch('/api/categories'),
      ])
      if (!productResponse.ok || !categoryResponse.ok) throw new Error('API error')
      setProducts(await productResponse.json())
      setCategories(await categoryResponse.json())
    } catch {
      setError('Gagal memuat produk')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  function updateUnit(index: number, field: keyof UnitForm, value: string) {
    setUnits((current) => current.map((unit, i) => (i === index ? { ...unit, [field]: value } : unit)))
  }

  function resetForm() {
    setSku('')
    setName('')
    setCategoryId('')
    setAllowDecimalQty(false)
    setMinStock('')
    setUnits([baseUnitForm])
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku,
          name,
          categoryId: categoryId || undefined,
          allowDecimalQty,
          minStock: Number(minStock || 0),
          units: units.map((unit) => ({
            name: unit.name,
            factor: Number(unit.factor),
            retailPrice: Number(unit.retailPrice),
            ...(unit.wholesalePrice !== '' ? { wholesalePrice: Number(unit.wholesalePrice) } : {}),
            barcodes: unit.barcodes
              .split(',')
              .map((code) => code.trim())
              .filter(Boolean),
          })),
        }),
      })
      if (!response.ok) {
        const data: { message?: string } = await response.json()
        setError(data.message ?? 'Gagal menyimpan')
        return
      }
      resetForm()
      setOpen(false)
      await load()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  async function toggleActive(product: Product) {
    setError('')
    const message = await send(`/api/products/${product.id}`, 'PATCH', { isActive: !product.isActive })
    if (message) setError(message)
    else await load()
  }

  const categoryName = (id: string | null) => categories.find((category) => category.id === id)?.name

  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Produk</h1>
        {canManage && !open && (
          <button className="bg-primary border-transparent font-semibold text-white" onClick={() => setOpen(true)}>
            Tambah produk
          </button>
        )}
      </div>

      {canManage && open && (
        <form
          className="border-line bg-surface mb-6 space-y-4 rounded-xl border p-4"
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-sm font-medium">
              SKU
              <input className="mt-1 block w-full" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={40} required />
            </label>
            <label className="block text-sm font-medium">
              Nama produk
              <input className="mt-1 block w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
            </label>
            <label className="block text-sm font-medium">
              Kategori
              <select
                className="border-line bg-surface mt-1 block w-full rounded-lg border px-3 py-2"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Tanpa kategori</option>
                {categories
                  .filter((category) => category.isActive)
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Stok minimum (satuan dasar)
              <input
                className="mt-1 block w-full"
                type="number"
                min="0"
                step="any"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={allowDecimalQty}
              onChange={(e) => setAllowDecimalQty(e.target.checked)}
            />
            Boleh jumlah desimal (barang timbangan atau liter)
          </label>

          <div>
            <p className="mb-1 text-sm font-medium">Satuan dan harga</p>
            <p className="text-muted mb-2 text-sm">
              Satuan pertama adalah satuan dasar (faktor 1), dan stok dihitung dengannya. Untuk satuan
              lain, isi faktor dengan jumlah satuan dasar di dalamnya, misalnya dus = 40. Harga grosir
              boleh kosong, nanti dipakai harga eceran. Beberapa barcode dipisah koma.
            </p>
            <div className="space-y-2">
              {units.map((unit, index) => (
                <div key={index} className="border-line grid gap-2 rounded-lg border p-3 md:grid-cols-6">
                  <input
                    aria-label="Nama satuan"
                    placeholder={index === 0 ? 'Satuan dasar, mis. bungkus' : 'Mis. dus'}
                    value={unit.name}
                    onChange={(e) => updateUnit(index, 'name', e.target.value)}
                    maxLength={30}
                    required
                  />
                  <input
                    aria-label="Faktor"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Faktor"
                    value={unit.factor}
                    disabled={index === 0}
                    onChange={(e) => updateUnit(index, 'factor', e.target.value)}
                    required
                  />
                  <input
                    aria-label="Harga eceran"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Harga eceran"
                    value={unit.retailPrice}
                    onChange={(e) => updateUnit(index, 'retailPrice', e.target.value)}
                    required
                  />
                  <input
                    aria-label="Harga grosir"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Harga grosir"
                    value={unit.wholesalePrice}
                    onChange={(e) => updateUnit(index, 'wholesalePrice', e.target.value)}
                  />
                  <input
                    aria-label="Barcode"
                    placeholder="Barcode"
                    value={unit.barcodes}
                    onChange={(e) => updateUnit(index, 'barcodes', e.target.value)}
                  />
                  {index > 0 ? (
                    <button type="button" onClick={() => setUnits((current) => current.filter((_, i) => i !== index))}>
                      Hapus
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
            <button type="button" className="mt-2 text-sm" onClick={() => setUnits((current) => [...current, emptyUnit])}>
              + Tambah satuan
            </button>
          </div>

          {error && (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
              {busy ? 'Menyimpan...' : 'Simpan produk'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm()
                setError('')
                setOpen(false)
              }}
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {!open && error && (
        <p role="alert" className="text-danger mb-3">
          {error}
        </p>
      )}
      {!products && !error && <p>Memuat...</p>}
      {products?.length === 0 && <p className="text-muted">Belum ada produk.</p>}

      <ul className="space-y-3">
        {products?.map((product) => (
          <li
            key={product.id}
            className={`border-line bg-surface rounded-xl border p-4 ${product.isActive ? '' : 'opacity-60'}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-lg font-semibold">
                {product.name}
                {!product.isActive && <span className="text-muted ml-2 text-sm font-normal">(diarsipkan)</span>}
              </p>
              <p className="text-muted text-sm">
                {product.sku}
                {categoryName(product.categoryId) && ` · ${categoryName(product.categoryId)}`}
              </p>
            </div>
            <p className="mt-1 text-sm">
              Stok: <strong>{quantity.format(Number(product.stockQty))}</strong> {product.baseUnit}
              {Number(product.minStock) > 0 && Number(product.stockQty) < Number(product.minStock) && (
                <span className="text-danger ml-2 font-medium">di bawah minimum</span>
              )}
            </p>

            {canManage && (
              <div className="mt-2 flex gap-2">
                <button className="text-sm" onClick={() => setEditingProduct(product.id)}>
                  Ubah
                </button>
                <button className="text-sm" onClick={() => toggleActive(product)}>
                  {product.isActive ? 'Arsipkan' : 'Aktifkan'}
                </button>
                <button className="text-sm" onClick={() => setAddingUnit(product.id)}>
                  Tambah satuan
                </button>
              </div>
            )}

            {editingProduct === product.id && (
              <ProductEditor
                product={product}
                categories={categories}
                onDone={(saved) => {
                  setEditingProduct(null)
                  if (saved) void load()
                }}
              />
            )}

{addingUnit === product.id && (
              <AddUnitForm
                productId={product.id}
                baseUnit={product.baseUnit}
                onSaved={() => void load()}
                onClose={() => setAddingUnit(null)}
              />
            )}

            <ul className="divide-line mt-2 divide-y text-sm">
              {product.units.map((unit) => (
                <li key={unit.id} className="py-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {unit.name}
                      {!unit.isBase && ` (isi ${quantity.format(Number(unit.factor))} ${product.baseUnit})`}
                      {unit.barcodes.length > 0 && <span className="text-muted"> · {unit.barcodes.join(', ')}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      {Object.entries(unit.prices)
                        .map(([tier, price]) => `${tier} ${rupiah.format(Number(price))}`)
                        .join(' · ')}
                                            {canManage && (
                        <>
                          <button className="px-2 py-1 text-xs" onClick={() => setEditingUnit(unit.id)}>
                            Ubah harga
                          </button>
                          <button className="px-2 py-1 text-xs" onClick={() => setEditingBarcodes(unit.id)}>
                            Barcode
                          </button>
                          <button className="px-2 py-1 text-xs" onClick={() => setRenamingUnit(unit.id)}>
                            Ubah nama
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                  {editingUnit === unit.id && (
                    <PriceEditor
                      unit={unit}
                      onDone={(saved) => {
                        setEditingUnit(null)
                        if (saved) void load()
                      }}
                    />
                  )}
                                    {editingBarcodes === unit.id && (
                    <BarcodeEditor
                      unitId={unit.id}
                      barcodes={unit.barcodes}
                      onChanged={() => void load()}
                      onClose={() => setEditingBarcodes(null)}
                    />
                  )}
                                    {renamingUnit === unit.id && (
                    <RenameUnitForm
                      unitId={unit.id}
                      currentName={unit.name}
                      onSaved={() => void load()}
                      onClose={() => setRenamingUnit(null)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default Products