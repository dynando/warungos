import { useState } from 'react'

export type User = { username: string; role: string }

function Login({ onLogin }: { onLogin: () => Promise<void> }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function login() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      if (response.ok) await onLogin()
      else if (response.status === 401) setError('Username atau password salah')
      else if (response.status === 429) setError('Terlalu banyak percobaan. Tunggu 5 menit.')
      else setError('Server bermasalah, coba lagi')
    } catch {
      setError('Server tidak dapat dihubungi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        login()
      }}
    >
      <p>
        <label>
          Username{' '}
          <input value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        </label>
      </p>
      <p>
        <label>
          Password{' '}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
      </p>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Memproses...' : 'Masuk'}</button>
    </form>
  )
}

export default Login