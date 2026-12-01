import { useState } from 'react'
import { adminLogin } from '../store'

export default function AdminLogin({ onSuccess }) {
  const [f, setF] = useState({ username: '', password: '', remember: false })
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [shake, setShake] = useState(false)

  const triggerShake = () => {
    setShake(false)
    requestAnimationFrame(() => setShake(true))
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!f.username.trim() || !f.password) { setErr('Username dan password wajib diisi'); triggerShake(); return }
    setLoading(true); setErr('')
    const res = await adminLogin(f.username.trim(), f.password, f.remember)
    if (res.ok) {
      onSuccess(res.admin)
    } else {
      setErr(res.error || 'Username atau password salah')
      triggerShake()
      setLoading(false)
    }
  }

  return (
    <main className="al">
      <section className="al__brand">
        <div className="al__blob al__blob--1" /><div className="al__blob al__blob--2" />
        <div className="al__brand-inner">
          <div className="al__logo"><span>🍱</span> Nyam<b>Box</b> <em>Admin</em></div>
          <h1>Kelola pesanan Nyam Box dalam satu panel.</h1>
          <ul>
            <li>🧾 Pantau pesanan masuk secara real-time</li>
            <li>🛵 Ubah status: Dibuat → Diantar → Selesai</li>
            <li>💬 Balas chat pelanggan langsung</li>
            <li>📊 Lihat omzet & menu terlaris</li>
          </ul>
          <img src="/img/hero_ricebox.png" alt="Ricebox" className="al__img" />
        </div>
      </section>

      <section className="al__form-wrap">
        <form className={`al__form ${shake ? 'shake' : ''}`} onAnimationEnd={() => setShake(false)} onSubmit={submit} noValidate>
          <div className="al__lock">🔐</div>
          <h2>Masuk Admin</h2>
          <p className="muted">Halaman ini khusus pengelola Nyam Box.</p>

          <label className="al__field">
            <span>Username</span>
            <div className="al__input"><i>👤</i>
              <input id="admin-username" autoFocus autoComplete="username" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} placeholder="admin" />
            </div>
          </label>

          <label className="al__field">
            <span>Password</span>
            <div className="al__input"><i>🔑</i>
              <input id="admin-password" type={show ? 'text' : 'password'} autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder="••••••••" />
              <button type="button" className="al__eye" onClick={() => setShow(s => !s)} id="admin-toggle-password" aria-label="Tampilkan password">{show ? '🙈' : '👁️'}</button>
            </div>
          </label>

          <label className="al__remember">
            <input type="checkbox" id="admin-remember" checked={f.remember} onChange={e => setF({ ...f, remember: e.target.checked })} />
            <span className="check" /> Ingat saya di perangkat ini
          </label>

          {err && <div className="al__err">⚠️ {err}</div>}

          <button className="btn btn--primary w100" id="admin-login" disabled={loading}>
            {loading ? <span className="spinner" /> : 'Masuk ke Dashboard →'}
          </button>

          <a href="/" className="al__back" id="admin-ke-toko">← Kembali ke toko</a>
        </form>
      </section>
    </main>
  )
}
