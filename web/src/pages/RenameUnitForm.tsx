import { useState } from 'react'

type Props = {
  unitId: string
  currentName: string
  onSaved: () => void
  onClose: () => void
}

function RenameUnitForm({ unitId, currentName, onSaved, onClose }: Props) {
  const [name, setName] = useState(currentName)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/product-units/${unitId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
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
      className="border-line bg-canvas mt-2 space-y-2 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label className="block text-sm font-medium">
        Nama satuan
        <input
          className="mt-1 block w-full md:w-64"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          required
        />
      </label>
      <p className="text-muted text-xs">Hanya nama yang berubah. Isi satuan, harga, barcode, dan stok tetap sama.</p>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          {busy ? 'Menyimpan...' : 'Simpan nama'}
        </button>
        <button type="button" onClick={onClose}>
          Batal
        </button>
      </div>
    </form>
  )
}

export default RenameUnitForm