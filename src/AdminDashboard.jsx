import { useState } from 'react'
import { useOrders, STATUSES, CANCELLED, ADMIN_PASSWORD, setStatus, deleteOrder, fmtDate, fmtTime, statusClass, getAdminSession } from './store'
import { rupiah } from './data'
import Chat from './Chat'
import { StatusTracker } from './MyOrders'
import { OrderReceipt } from './OrderReceipt'

const NEXT_LABEL = { 'Pesanan Dibuat': '🛵 Antar Sekarang', 'Diantar': '🎉 Tandai Selesai' }

function Login({ onOk }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState(false)
  const submit = (e) => { e.preventDefault(); if (pw === ADMIN_PASSWORD) { sessionStorage.setItem('ricebox-admin', '1'); onOk() } else setErr(true) }
  return (
    <section className="section page">
      <form className="panel admin-login" onSubmit={submit}>
        <div className="success__ic">🔐</div>
        <h2>Login Admin</h2>
        <p className="muted small">Password demo: <code>{ADMIN_PASSWORD}</code></p>
        <input className="input" id="admin-password" type="password" value={pw} onChange={e => { setPw(e.target.value); setErr(false) }} placeholder="Password admin" autoFocus />
        {err && <small className="err">Password salah</small>}
        <button className="btn btn--primary w100" id="admin-login">Masuk</button>
      </form>
    </section>
  )
}

export default function AdminDashboard() {
  const [authed, setAuthed] = useState(() => sessionStorage.getItem('ricebox-admin') === '1' || !!getAdminSession())
  const orders = useOrders()
  const [selected, setSelected] = useState(null)
  const [filter, setFilter] = useState('Semua')

  if (!authed) return <Login onOk={() => setAuthed(true)} />

  const list = filter === 'Semua' ? orders : orders.filter(o => o.status === filter)
  const order = orders.find(o => o.kode === selected) || list[0]
  const count = (s) => orders.filter(o => o.status === s).length
  const omzet = orders.filter(o => o.status !== CANCELLED).reduce((s, o) => s + o.t.total, 0)

  const productStats = {}
  orders.filter(o => o.status !== CANCELLED).forEach(o => o.items.forEach(i => {
    productStats[i.id] ??= { name: i.name, sold: 0 }
    productStats[i.id].sold += i.qty
  }))
  const productList = Object.values(productStats).sort((a, b) => b.sold - a.sold).slice(0, 8)

  const idx = order ? STATUSES.indexOf(order.status) : -1
  const next = idx >= 0 && idx < STATUSES.length - 1 ? STATUSES[idx + 1] : null

  return (
    <section className="section page page--admin">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Admin</span>
          <h2>Dashboard Admin Nyam Box</h2>
          <p>Kelola pesanan, perbarui status pengantaran, dan balas chat pelanggan.</p>
        </div>

        <div className="admin-stats">
          <div className="stat"><b>{orders.length}</b><span>Total pesanan</span></div>
          <div className="stat"><b>{count('Pesanan Dibuat')}</b><span>🧾 Perlu disiapkan</span></div>
          <div className="stat"><b>{count('Diantar')}</b><span>🛵 Sedang diantar</span></div>
          <div className="stat"><b>{rupiah(omzet)}</b><span>Omzet</span></div>
        </div>

        <div className="filters">
          {['Semua', ...STATUSES, CANCELLED].map(s => (
            <button key={s} className={`pill ${filter === s ? 'pill--active' : ''}`} onClick={() => { setFilter(s); setSelected(null) }} id={`admin-filter-${s}`}>{s}</button>
          ))}
        </div>

        {orders.length === 0 ? (
          <div className="empty-state panel"><div>📭</div><h3>Belum ada pesanan masuk</h3><p className="muted">Pesanan pelanggan akan muncul di sini secara real-time.</p></div>
        ) : (
          <div className="admin-layout">
            <aside className="order-list">
              {list.length === 0 && <p className="muted small">Tidak ada pesanan.</p>}
              {list.map(o => (
                <button key={o.kode} id={`admin-order-${o.kode}`} className={`order-item ${o.kode === order?.kode ? 'on' : ''}`} onClick={() => setSelected(o.kode)}>
                  <div><b>{o.kode}</b>{o.unreadAdmin > 0 && <span className="unread">{o.unreadAdmin}</span>}</div>
                  <small>{o.nama} · {rupiah(o.t.total)}</small>
                  <small>{fmtDate(o.createdAt)} {fmtTime(o.createdAt)}</small>
                  <span className={statusClass(o.status)}>{o.status}</span>
                </button>
              ))}
            </aside>

            {order && (
              <div className="order-detail panel">
                <div className="order-detail__top">
                  <div><h3>{order.kode}</h3><small className="muted">Dibuat {fmtDate(order.createdAt)} {fmtTime(order.createdAt)}</small></div>
                  <span className={statusClass(order.status)}>{order.status}</span>
                </div>
                <StatusTracker order={order} />
                <div className="status-actions">
                  {next && <button className="btn btn--primary grow" id="admin-next-status" onClick={() => setStatus(order.kode, next)}>{NEXT_LABEL[order.status]}</button>}
                  {order.status !== CANCELLED && order.status !== 'Selesai' && (
                    <button className="btn btn--ghost" id="admin-cancel" onClick={() => confirm('Batalkan pesanan ini?') && setStatus(order.kode, CANCELLED)}>Batalkan</button>
                  )}
                  <button className="btn btn--danger" id="admin-delete" onClick={() => { if (confirm('Hapus pesanan ini permanen?')) { deleteOrder(order.kode); setSelected(null) } }}>Hapus</button>
                </div>
                <OrderReceipt order={order} />
              </div>
            )}

            <div className="admin-side">
              {order && <Chat key={order.kode} order={order} me="admin" title={`Chat: ${order.nama}`} />}
              <div className="panel sales-summary">
                <h3>📊 Menu Terlaris</h3>
                {productList.map((p, i) => (
                  <div key={p.name} className="sales-row"><span>{i + 1}. {p.name}</span><b>{p.sold}</b></div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
