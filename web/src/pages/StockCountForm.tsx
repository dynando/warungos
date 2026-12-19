import { useState } from 'react'

type Unit = { id: string; name: string; factor: string; isBase: boolean }
type Line = { unitId: string; qty: string }

type Props = {
  product: { id: string; baseUnit: string; stockQty: string; units: Unit[] }
  onSaved: () => void
}

const qtyFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

function signed(value: number) {
  return `${value > 0 ? '+' : ''}${qtyFormat.format(value)}`
}

function StockCountForm({ product, onSaved }: Props) {
  const baseId = product.units.find((u) => u.isBase)?.id ?? product.units[0]?.id ?? ''
  const [lines, setLines] = useState<Line[]>([{ unitId: baseId, qty: '' }])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  // Preview only: the server does the real calculation
  const filled = lines.every((line) => line.qty !== '')
  const counted =
    Math.round(
      lines.reduce((sum, line) => {
        const unit = product.units.find((u) => u.id === line.unitId)
        return sum + Number(line.qty || 0) * Number(unit?.factor ?? 0)
      }, 0) * 1000,
    ) / 1000
  const system = Number(product.stockQty)
  const difference = Math.round((counted - system) * 1000) / 1000

  function changeLine(index: number, change: Partial<Line>) {
    setLines(lines.map((line, i) => (i === index ? { ...line, ...change } : line)))
  }

  async function save() {
    setError('')
    setMessage('')
    if (
      difference !== 0 &&
      !window.confirm(
        `Stok sistem ${qtyFormat.format(system)} ${product.baseUnit} akan menjadi ${qtyFormat.format(counted)} ${product.baseUnit} (selisih ${signed(difference)}). Lanjutkan?`,
      )
    ) {
      return
    }
    setBusy(true)
    try {
      const response = await fetch(`/api/products/${product.id}/stock-count`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lines: lines.map((line) => ({ unitId: line.unitId, qty: Number(line.qty) })),
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      })
      const data: { message?: string; changed?: boolean; difference?: string } = await response.json()
      if (!response.ok) {
        setError(data.message ?? 'Gagal menyimpan')
        return
      }
      setMessage(
        data.changed
          ? `Stok disesuaikan, selisih ${signed(Number(data.difference))} ${product.baseUnit}`
          : 'Tidak ada selisih, stok tidak diubah',
      )
      setLines([{ unitId: baseId, qty: '' }])
      setNote('')
      onSaved()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="border-line bg-surface space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <h2 className="text-lg font-semibold">Hitung fisik (stok opname)</h2>
      <p className="text-muted text-sm">
        Masukkan hasil hitung di rak. Boleh beberapa satuan, misalnya 3 dus dan 5 bungkus. Sistem mencatat selisihnya.
      </p>

      {lines.map((line, index) => (
        <div key={index} className="flex flex-wrap items-end gap-2">
          <label className="block text-sm font-medium">
            Jumlah
            <input
              className="mt-1 block w-32"
              type="number"
              min="0"
              step="any"
              value={line.qty}
              onChange={(e) => changeLine(index, { qty: e.target.value })}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Satuan
            <select className="mt-1 block" value={line.unitId} onChange={(e) => changeLine(index, { unitId: e.target.value })}>
              {product.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {lines.length > 1 && (
            <button type="button" className="px-2 py-1 text-xs" onClick={() => setLines(lines.filter((_, i) => i !== index))}>
              Hapus baris
            </button>
          )}
        </div>
      ))}

      {lines.length < 5 && (
        <button type="button" className="text-sm" onClick={() => setLines([...lines, { unitId: baseId, qty: '' }])}>
          Tambah satuan lain
        </button>
      )}

      {filled && (
        <p className="text-sm">
          Hasil hitung: <strong>{qtyFormat.format(counted)}</strong> {product.baseUnit}. Stok sistem:{' '}
          <strong>{qtyFormat.format(system)}</strong> {product.baseUnit}. Selisih:{' '}
          <strong className={difference < 0 ? 'text-danger' : ''}>
            {signed(difference)} {product.baseUnit}
          </strong>
        </p>
      )}

      <label className="block text-sm font-medium">
        Catatan (boleh kosong)
        <input className="mt-1 block w-full" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </label>

      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      {message && <p className="text-primary text-sm font-medium">{message}</p>}

      <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
        {busy ? 'Menyimpan...' : 'Simpan hasil hitung'}
      </button>
    </form>
  )
}

export default StockCountForm