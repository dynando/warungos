import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import type { User } from './Login'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 font-medium ${isActive ? 'bg-white/15 text-accent' : 'text-white/80 hover:bg-white/10'}`

type Props = { user: User; onLogout: () => void; children: ReactNode }

function Layout({ user, onLogout, children }: Props) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-primary flex flex-wrap items-center gap-2 p-4 text-white md:w-60 md:flex-col md:items-stretch">
        <p className="mr-4 text-xl font-extrabold md:mb-4">
          Warung<span className="text-accent">OS</span>
        </p>
        <nav className="flex gap-1 md:flex-col">
          <NavLink to="/" end className={linkClass}>
            Beranda
          </NavLink>
          {user.permissions.includes('pos.use') && (
  <NavLink to="/shift" className={linkClass}>
    Shift
  </NavLink>
)}
{user.permissions.includes('pos.use') && (
  <NavLink to="/kasir" className={linkClass}>
    Kasir
  </NavLink>
)}
          {user.permissions.includes('products.view') && (
            <>
              <NavLink to="/produk" className={linkClass}>
                Produk
              </NavLink>
              <NavLink to="/kategori" className={linkClass}>
                Kategori
              </NavLink>
              <NavLink to="/stok-menipis" className={linkClass}>
                Stok menipis
              </NavLink>
            </>
          )}

          {user.permissions.includes('products.manage') && (
            <NavLink to="/stok" className={linkClass}>
              Stok
            </NavLink>
          )}

          {user.permissions.includes('products.manage') && (
            <NavLink to="/pemasok" className={linkClass}>
              Pemasok
            </NavLink>
          )}

                    {user.permissions.includes('products.manage') && (
            <NavLink to="/pembelian" className={linkClass}>
              Pembelian
            </NavLink>
          )}

           {user.permissions.includes('products.manage') && (
            <NavLink to="/hutang" className={linkClass}>
              Hutang
            </NavLink>
          )}

          {user.permissions.includes('pos.use') && (
            <NavLink to="/riwayat" className={linkClass}>
              Riwayat
            </NavLink>
          )}

{user.permissions.includes('pos.use') && (
            <NavLink to="/piutang" className={linkClass}>
              Kasbon
            </NavLink>
          )}

          {user.permissions.includes('pos.use') && (
            <NavLink to="/pengeluaran" className={linkClass}>
              Pengeluaran
            </NavLink>
          )}

          {user.permissions.includes('products.manage') && (
            <NavLink to="/pelanggan" className={linkClass}>
              Pelanggan
            </NavLink>
          )}

          {user.permissions.includes('users.manage') && (
            <NavLink to="/pengguna" className={linkClass}>
              Pengguna
            </NavLink>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3 md:mt-auto md:ml-0 md:flex-col md:items-stretch">
          <p className="text-sm text-white/80">
            {user.username} ({user.role})
          </p>
          <button className="text-ink border-transparent" onClick={onLogout}>
            Keluar
          </button>
        </div>
      </aside>
      <main className="flex-1 p-6 md:p-8">{children}</main>
    </div>
  )
}

export default Layout
