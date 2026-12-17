import { useState } from 'react'

export type User = { username: string; role: string; permissions: string[] }

const fieldClass = 'mt-1 block w-full py-2.5 focus:border-primary'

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
    <main className="grid min-h-screen grid-rows-[auto_1fr] md:grid-cols-2 md:grid-rows-1">
      <section className="bg-primary flex flex-col justify-center px-8 py-10 text-white md:px-16">
        <p className="text-3xl font-extrabold md:text-5xl">
          Warung<span className="text-accent">OS</span>
        </p>
        <p className="mt-3 max-w-sm text-white/80">Kelola toko dengan rapi, dengan atau tanpa internet.</p>
      </section>

      <section className="flex items-start justify-center px-6 py-10 md:items-center">
        <form
          className="w-full max-w-sm space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            login()
          }}
        >
          <h1 className="text-2xl font-bold">Masuk</h1>
          <label className="block text-sm font-medium">
            Username
            <input
              className={fieldClass}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              autoFocus
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className={fieldClass}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error && (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          )}
          <button
            className="bg-primary hover:bg-primary-dark w-full border-transparent py-2.5 font-semibold text-white disabled:opacity-60"
            disabled={busy}
          >
            {busy ? 'Memproses...' : 'Masuk'}
          </button>
        </form>
      </section>
    </main>
  )
}

export default Login