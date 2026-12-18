import { useState } from 'react'

type Props = {
  productId: string
  baseUnit: string
  onSaved: () => void
  onClose: () => void
}

function AddUnitForm({ productId, baseUnit, onSaved, onClose }: Props) {
  const [name, setName] = useState('')
  const [factor, setFactor] = useState('')
  const [retailPrice, setRetailPrice] = useState('')
  const [wholesalePrice, setWholesalePrice] = useState('')
  const [barcodes, setBarcodes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/products/${productId}/units`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          factor: Number(factor),
          retailPrice: Number(retailPrice),
          ...(wholesalePrice !== '' ? { wholesalePrice: Number(wholesalePrice) } : {}),
          barcodes: barcodes
            .split(',')
            .map((code) => code.trim())
            .filter(Boolean),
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
        save()
      }}
    >
      <p className="text-muted text-sm">
        Contoh: karung dengan isi 50 {baseUnit}. Ukuran karung dari pemasok lain bisa disesuaikan saat pembelian.
        Harga grosir boleh kosong. Beberapa barcode dipisah koma.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Nama satuan
          <input className="mt-1 block w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required />
        </label>
        <label className="block text-sm font-medium">
          Isi ({baseUnit} per satuan ini)
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={factor} onChange={(e) => setFactor(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium">
          Harga eceran
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={retailPrice} onChange={(e) => setRetailPrice(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium">
          Harga grosir
          <input className="mt-1 block w-full" type="number" min="0" step="any" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} />
        </label>
        <label className="block text-sm font-medium md:col-span-2">
          Barcode
          <input className="mt-1 block w-full" value={barcodes} onChange={(e) => setBarcodes(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan satuan'}
        </button>
        <button type="button" onClick={onClose}>
          Batal
        </button>
      </div>
    </form>
  )
}

export default AddUnitForm