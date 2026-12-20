import { useCallback, useEffect, useState } from 'react'

type CurrentShift = { id: string; openedAt: string; openingCash: string }
type ShiftRow = {
  id: string
  username: string
  openedAt: string
  closedAt: string | null
  openingCash: string
  expectedCash: string | null
  countedCash: string | null
  difference: string | null
  note: string | null
}
type Closed = { openingCash: string; expectedCash: string; countedCash: string; difference: string }

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 })
const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' })

function Shift({ canManage }: { canManage: boolean }) {
  const [current, setCurrent] = useState<CurrentShift | null | undefined>(undefined)
  const [history, setHistory] = useState<ShiftRow[] | null>(null)
  const [openingCash, setOpeningCash] = useState('')
  const [countedCash, setCountedCash] = useState('')
  const [note, setNote] = useState('')
  const [lastClosed, setLastClosed] = useState<Closed | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/shifts/current')
      if (!response.ok) throw new Error('API error')
      setCurrent(await response.json())
      if (canManage) {
        const list = await fetch('/api/shifts')
        if (!list.ok) throw new Error('API error')
        setHistory(await list.json())
      }
    } catch {
      setError('Gagal memuat data shift')
    }
  }, [canManage])

  useEffect(() => {
    load()
  }, [load])

  async function send(path: string, body: object) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.error ?? data.message ?? 'Gagal menyimpan')
        return null
      }
      return data
    } catch {
      setError('Server tidak dapat dihubungi')
      return null
    } finally {
      setBusy(false)
    }
  }

  async function openShift(event: React.FormEvent) {
    event.preventDefault()
    const result = await send('/api/shifts/open', { openingCash: Number(openingCash) })
    if (result) {
      setOpeningCash('')
      setLastClosed(null)
      await load()
    }
  }

  async function closeShift(event: React.FormEvent) {
    event.preventDefault()
    const counted = Number(countedCash)
    if (!window.confirm(`Tutup shift dengan uang hasil hitung ${rupiah.format(counted)}?`)) return
    const result = await send('/api/shifts/close', { countedCash: counted, note: note || undefined })
    if (result) {
      setLastClosed(result)
      setCountedCash('')
      setNote('')
      await load()
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Shift kasir</h1>

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      {current === undefined && !error && <p className="text-muted">Memuat...</p>}

      {current === null && (
        <form onSubmit={openShift} className="border-line bg-surface space-y-3 rounded-xl border p-4">
          <p className="font-medium">Belum ada shift terbuka. Buka shift untuk mulai berjualan.</p>
          <label className="block text-sm font-medium">
            Uang kas awal (Rp)
            <input
              className="mt-1 block w-full md:w-64"
              type="number"
              min="0"
              step="any"
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
              required
            />
          </label>
          <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
            {busy ? 'Menyimpan...' : 'Buka shift'}
          </button>
        </form>
      )}

      {current && (
        <form onSubmit={closeShift} className="border-line bg-surface space-y-3 rounded-xl border p-4">
          <p className="font-medium">
            Shift terbuka sejak {dateTime.format(new Date(current.openedAt))}. Kas awal{' '}
            {rupiah.format(Number(current.openingCash))}.
          </p>
          <label className="block text-sm font-medium">
            Uang di laci hasil hitung (Rp)
            <input
              className="mt-1 block w-full md:w-64"
              type="number"
              min="0"
              step="any"
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Catatan (boleh kosong)
            <input
              className="mt-1 block w-full"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
            {busy ? 'Menyimpan...' : 'Tutup shift'}
          </button>
        </form>
      )}

      {lastClosed && (
        <div className="border-line bg-surface rounded-xl border p-4">
          <p className="font-medium">Shift ditutup.</p>
          <p className="text-sm">Seharusnya: {rupiah.format(Number(lastClosed.expectedCash))}</p>
          <p className="text-sm">Hasil hitung: {rupiah.format(Number(lastClosed.countedCash))}</p>
          <p className={`text-sm font-medium ${Number(lastClosed.difference) === 0 ? '' : 'text-danger'}`}>
            Selisih: {rupiah.format(Number(lastClosed.difference))}
          </p>
        </div>
      )}

      {canManage && history && (
        <section>
          <h2 className="mb-2 text-lg font-bold">Riwayat shift</h2>
          {history.length === 0 && <p className="text-muted">Belum ada shift.</p>}
          <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
            {history.map((row) => (
              <li key={row.id} className="px-4 py-3 text-sm">
                <p className="font-medium">
                  {row.username}, {dateTime.format(new Date(row.openedAt))}
                  {!row.closedAt && <span className="ml-2 font-medium">(masih terbuka)</span>}
                </p>
                <p>
                  Kas awal {rupiah.format(Number(row.openingCash))}
                  {row.closedAt && row.countedCash !== null && row.expectedCash !== null && (
                    <>
                      , seharusnya {rupiah.format(Number(row.expectedCash))}, hitung{' '}
                      {rupiah.format(Number(row.countedCash))}, selisih{' '}
                      <span className={Number(row.difference) === 0 ? '' : 'text-danger font-medium'}>
                        {rupiah.format(Number(row.difference))}
                      </span>
                    </>
                  )}
                </p>
                {row.note && <p className="text-muted">Catatan: {row.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export default Shift
