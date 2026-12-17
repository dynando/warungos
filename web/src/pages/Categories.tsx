import { useCallback, useEffect, useState } from 'react'

type Category = { id: string; name: string; isActive: boolean }

function Categories({ canManage }: { canManage: boolean }) {
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/categories')
      if (!response.ok) throw new Error('API error')
      setCategories(await response.json())
    } catch {
      setError('Gagal memuat kategori')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function add() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!response.ok) {
        const data: { message?: string } = await response.json()
        setError(data.message ?? 'Gagal menyimpan')
        return
      }
      setName('')
      await load()
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="mb-4 text-2xl font-bold">Kategori</h1>

      {canManage && (
        <form
          className="mb-4 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <input
            className="flex-1"
            aria-label="Nama kategori"
            placeholder="Nama kategori baru"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            required
          />
          <button className="bg-primary border-transparent font-semibold text-white" disabled={busy}>
            Tambah
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-danger mb-3">
          {error}
        </p>
      )}
      {!categories && !error && <p>Memuat...</p>}
      {categories?.length === 0 && <p className="text-muted">Belum ada kategori.</p>}
      {categories && categories.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
          {categories.map((category) => (
            <li key={category.id} className="px-4 py-3">
              {category.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default Categories