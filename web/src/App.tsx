import { useCallback, useEffect, useState } from 'react'
import Login, { type User } from './Login'

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline'>('loading')

  const loadUser = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/me')
      if (!response.ok && response.status !== 401) throw new Error('API error')
      setUser(response.ok ? await response.json() : null)
      setStatus('ready')
    } catch {
      setStatus('offline')
    }
  }, [])

  useEffect(() => {
    loadUser()
  }, [loadUser])

  async function logout() {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error('API error')
      setUser(null)
    } catch {
      alert('Gagal keluar. Periksa apakah server berjalan.')
    }
  }

  if (status === 'loading') return <p className="p-6">Memuat...</p>
  if (status === 'offline') return <p className="text-danger p-6">Server tidak dapat dihubungi</p>
  if (!user) return <Login onLogin={loadUser} />

  return (
    <main className="p-6">
      <p className="mb-4">
        Masuk sebagai <strong>{user.username}</strong> ({user.role})
      </p>
      <button onClick={logout}>Keluar</button>
    </main>
  )
}

export default App