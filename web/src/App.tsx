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

  return (
    <main>
      <h1>WarungOS</h1>
      {status === 'loading' && <p>Memuat...</p>}
      {status === 'offline' && <p>Server tidak dapat dihubungi</p>}
      {status === 'ready' && !user && <Login onLogin={loadUser} />}
      {status === 'ready' && user && (
        <>
          <p>
            Masuk sebagai <strong>{user.username}</strong> ({user.role})
          </p>
          <button onClick={logout}>Keluar</button>
        </>
      )}
    </main>
  )
}

export default App