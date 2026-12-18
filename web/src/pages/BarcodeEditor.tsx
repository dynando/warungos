import { useState } from 'react'

type Props = {
  unitId: string
  barcodes: string[]
  onChanged: () => void
  onClose: () => void
}

function BarcodeEditor({ unitId, barcodes, onChanged, onClose }: Props) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Returns true when the change was saved
  async function request(url: string, method: 'POST' | 'DELETE', body?: unknown) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(url, {
        method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      })
      if (!response.ok) {
        const data: { message?: string } = await response.json()
        setError(data.message ?? 'Gagal menyimpan')
        return false
      }
      onChanged()
      return true
    } catch {
      setError('Server tidak dapat dihubungi')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    const saved = await request(`/api/product-units/${unitId}/barcodes`, 'POST', { barcode: code })
    if (saved) setCode('')
  }

  async function remove(barcode: string) {
    if (!window.confirm(`Hapus barcode ${barcode}?`)) return
    await request(`/api/product-units/${unitId}/barcodes/${encodeURIComponent(barcode)}`, 'DELETE')
  }

  return (
    <div className="border-line bg-canvas mt-2 space-y-2 rounded-lg border p-3">
      {barcodes.length === 0 && <p className="text-muted text-sm">Belum ada barcode.</p>}
      {barcodes.length > 0 && (
        <ul className="space-y-1 text-sm">
          {barcodes.map((barcode) => (
            <li key={barcode} className="flex items-center justify-between gap-2">
              <span>{barcode}</span>
              <button className="px-2 py-1 text-xs" disabled={busy} onClick={() => remove(barcode)}>
                Hapus
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input
          className="flex-1"
          aria-label="Barcode baru"
          placeholder="Ketik atau pindai barcode"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={50}
          autoFocus
          required
        />
        <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
          Tambah
        </button>
      </form>
      <p className="text-muted text-xs">Arahkan kursor ke kolom ini, lalu pindai kemasan dengan scanner.</p>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <button type="button" onClick={onClose}>
        Selesai
      </button>
    </div>
  )
}

export default BarcodeEditor