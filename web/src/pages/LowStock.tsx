import { useEffect, useState } from 'react'

type Product = {
  id: string
  sku: string
  name: string
  baseUnit: string
  stockQty: string
  minStock: string
  isActive: boolean
}

const qtyFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

function LowStock() {
  const [products, setProducts] = useState<Product[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch('/api/products')
        if (!response.ok) throw new Error('API error')
        setProducts(await response.json())
      } catch {
        setError('Gagal memuat data. Periksa apakah server berjalan.')
      }
    }
    void load()
  }, [])

  const low = (products ?? [])
    .filter((p) => p.isActive && Number(p.minStock) > 0 && Number(p.stockQty) < Number(p.minStock))
    .map((p) => ({ ...p, shortage: Number(p.minStock) - Number(p.stockQty) }))
    .sort((a, b) => b.shortage - a.shortage)

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Stok menipis</h1>
      <p className="text-muted text-sm">
        Produk aktif yang stoknya di bawah batas minimum. Batas minimum diatur lewat tombol Ubah di halaman Produk.
      </p>

      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      {!error && products === null && <p>Memuat...</p>}

      {products !== null && (
        <div className="border-line overflow-x-auto rounded-lg border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-canvas text-muted">
              <tr>
                <th className="p-2">SKU</th>
                <th className="p-2">Produk</th>
                <th className="p-2 text-right">Stok</th>
                <th className="p-2 text-right">Minimum</th>
                <th className="p-2 text-right">Kurang</th>
              </tr>
            </thead>
            <tbody>
              {low.map((p) => (
                <tr key={p.id} className="border-line border-t">
                  <td className="p-2">{p.sku}</td>
                  <td className="p-2">{p.name}</td>
                  <td className="text-danger p-2 text-right font-medium">
                    {qtyFormat.format(Number(p.stockQty))} {p.baseUnit}
                  </td>
                  <td className="p-2 text-right">
                    {qtyFormat.format(Number(p.minStock))} {p.baseUnit}
                  </td>
                  <td className="p-2 text-right font-medium">
                    {qtyFormat.format(p.shortage)} {p.baseUnit}
                  </td>
                </tr>
              ))}
              {low.length === 0 && (
                <tr>
                  <td className="text-muted p-3" colSpan={5}>
                    Semua stok aman.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default LowStock