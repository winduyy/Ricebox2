import AdminLogin from './AdminLogin'
import AdminDashboard from '../AdminDashboard'
import { useAdminAuth, adminLogout } from '../store'

export default function AdminApp() {
  const { admin, loading } = useAdminAuth()

  if (loading) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <div className="spinner" style={{ width: 36, height: 36 }} />
      </div>
    )
  }

  if (!admin) {
    return <AdminLogin onSuccess={() => {}} />
  }

  return (
    <div className="admin-app-wrap">
      <header className="nav nav--solid">
        <div className="container nav__inner">
          <div className="logo">
            <span className="logo__icon">🍱</span> Nyam<b>Box</b> <em>Admin Panel</em>
          </div>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <span className="muted small">👤 {admin.username}</span>
            <a href="/" className="btn btn--ghost btn--sm">🏪 Lihat Toko</a>
            <button type="button" className="btn btn--ghost btn--sm" onClick={adminLogout} id="btn-admin-logout">🚪 Keluar</button>
          </div>
        </div>
      </header>
      <AdminDashboard />
    </div>
  )
}
