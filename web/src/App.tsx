import { useEffect, useState } from 'react'

function App() {
  const [message, setMessage] = useState('Memeriksa koneksi...')

  useEffect(() => {
    const controller = new AbortController()

    async function checkConnection() {
      try {
        const response = await fetch('/api/health/db', {
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('API error')
        const data: { database: string } = await response.json()
        setMessage(`Terhubung ke database: ${data.database}`)
      } catch {
        if (!controller.signal.aborted) setMessage('Tidak terhubung')
      }
    }

    checkConnection()
    return () => controller.abort()
  }, [])

  return (
    <main>
      <h1>WarungOS</h1>
      <p>{message}</p>
    </main>
  )
}

export default App