import { useEffect, useState } from 'react'

type Account = { username: string; role: string; isActive: boolean }

function Users() {
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch('/api/users')
        if (!response.ok) throw new Error('API error')
        setAccounts(await response.json())
      } catch {
        setError('Gagal memuat daftar pengguna')
      }
    }
    load()
  }, [])

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Pengguna</h1>
      {error && <p className="text-danger">{error}</p>}
      {!error && !accounts && <p>Memuat...</p>}
      {accounts && (
        <ul className="border-line bg-surface divide-line max-w-xl divide-y rounded-xl border">
          {accounts.map((account) => (
            <li key={account.username} className="flex justify-between gap-4 px-4 py-3">
              <span className="font-medium">{account.username}</span>
              <span className="text-muted">
                {account.role}
                {!account.isActive && ' · nonaktif'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default Users