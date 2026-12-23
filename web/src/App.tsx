import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import Layout from './Layout'
import Users from './pages/Users'
import { useCallback, useEffect, useState } from 'react'
import Login, { type User } from './Login'
import Categories from './pages/Categories'
import Products from './pages/Products'
import Stock from './pages/Stock'
import LowStock from './pages/LowStock'
import Suppliers from './pages/Suppliers'
import Purchases from './pages/Purchases'
import Payables from './pages/Payables'
import Shift from './pages/Shift'
import Customers from './pages/Customers'
import Cashier from './pages/Cashier'
import History from './pages/History'
import Receivables from './pages/Receivables'
import Expenses from './pages/Expenses'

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
    <BrowserRouter>
      <Layout user={user} onLogout={logout}>
        <Routes>
          
          <Route path="/" element={<h1 className="text-2xl font-bold">Halo, {user.username}</h1>} />
          {user.permissions.includes('users.manage') && <Route path="/pengguna" element={<Users />} />}
          {user.permissions.includes('products.view') && (
            <>
              <Route
                path="/produk"
                element={<Products canManage={user.permissions.includes('products.manage')} />}
              />
              <Route
                path="/kategori"
                element={<Categories canManage={user.permissions.includes('products.manage')} />}
              />
              <Route path="/stok-menipis" element={<LowStock />} />
            </>
             )}
            {user.permissions.includes('products.manage') && <Route path="/stok" element={<Stock />} />}
            {user.permissions.includes('products.manage') && <Route path="/pemasok" element={<Suppliers />} />}
            {user.permissions.includes('products.manage') && <Route path="/pembelian" element={<Purchases />} />}
            {user.permissions.includes('products.manage') && <Route path="/hutang" element={<Payables />} />}
          {user.permissions.includes('pos.use') && (
            <Route path="/shift" element={<Shift canManage={user.permissions.includes('products.manage')} />} />
            )}
            {user.permissions.includes('products.manage') && <Route path="/pelanggan" element={<Customers />} />}
            {user.permissions.includes('pos.use') && <Route path="/kasir" element={<Cashier />} />}
            {user.permissions.includes('pos.use') && (
              <Route path="/riwayat" element={<History canCancel={user.permissions.includes('sales.cancel')} />} />
            )}
            {user.permissions.includes('pos.use') && (
              <Route path="/piutang" element={<Receivables canEditDue={user.permissions.includes('products.manage')} />} />
            )}
            {user.permissions.includes('pos.use') && (
              <Route path="/pengeluaran" element={<Expenses isOwner={user.permissions.includes('expenses.manage')} />} />
            )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}

export default App