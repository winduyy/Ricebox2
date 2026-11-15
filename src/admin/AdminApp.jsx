import { useState } from 'react'
import AdminLogin from './AdminLogin'
import AdminDashboard from '../AdminDashboard'
import { getAdminSession, adminLogout } from '../store'

export default function AdminApp() {
  const [session, setSession] = useState(getAdminSession)

  const handleSuccess = () => {
    sessionStorage.setItem('ricebox-admin', '1')
    setSession(getAdminSession())
  }

  const handleLogout = () => {
    adminLogout()
    sessionStorage.removeItem('ricebox-admin')
    setSession(null)
  }

  if (!session) {
    return <AdminLogin onSuccess={handleSuccess} />
  }

  return (
    <div className="admin-app-wrap">
      <header className="nav nav--solid">
        <div className="container nav__inner">
          <div className="logo">
            <span className="logo__icon">🍱</span> Nyam<b>Box</b> <em>Admin Panel</em>
          </div>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <a href="/" className="btn btn--ghost btn--sm">🏪 Lihat Toko</a>
            <button className="btn btn--ghost btn--sm" onClick={handleLogout} id="btn-admin-logout">🚪 Keluar</button>
          </div>
        </div>
      </header>
      <AdminDashboard />
    </div>
  )
}

