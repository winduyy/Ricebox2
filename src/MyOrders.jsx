import { useState } from 'react'
import Chat from './Chat'
import { OrderReceipt } from './OrderReceipt'
import { useOrders, getMyCodes, setStatus, STATUSES, STATUS_INFO, CANCELLED, fmtDate, fmtTime, statusClass } from './store'
import { rupiah } from './data'

/** Tracker: Pesanan Dibuat → Diantar → Selesai */
export function StatusTracker({ order }) {
  if (order.status === CANCELLED) return <div className="tracker tracker--cancel">❌ Pesanan dibatalkan</div>
  const idx = STATUSES.indexOf(order.status)
  const timeOf = (s) => [...(order.history || [])].reverse().find(h => h.status === s)?.at
  return (
    <div className="tracker" style={{ '--progress': `${(idx / (STATUSES.length - 1)) * 100}%` }}>
      <div className="tracker__line"><i /></div>
      {STATUSES.map((s, i) => {
        const at = i <= idx && timeOf(s)
        return (
          <div key={s} className={`tracker__step ${i <= idx ? 'done' : ''} ${i === idx ? 'now' : ''}`}>
            <span className="tracker__dot">{i < idx ? '✓' : STATUS_INFO[s].icon}</span>
            <b>{s}</b>
            <small>{at ? `${fmtDate(at)} · ${fmtTime(at)}` : STATUS_INFO[s].desc}</small>
          </div>
        )
      })}
    </div>
  )
}

/** Tombol pelanggan untuk menandai pesanan sudah diterima */
export function ReceivedButton({ order }) {
  if (order.status !== 'Diantar') return null
  return (
    <button className="btn btn--primary w100" id={`terima-${order.kode}`} onClick={() => setStatus(order.kode, 'Selesai')}>
      ✅ Pesanan Sudah Saya Terima
    </button>
  )
}

export default function MyOrders({ initial, onShop }) {
  const orders = useOrders()
  const codes = getMyCodes()
  const mine = orders.filter(o => codes.includes(o.kode))
  const [sel, setSel] = useState(initial || mine[0]?.kode)
  const order = mine.find(o => o.kode === sel) || mine[0]

  if (!mine.length) return (
    <section className="section page">
      <div className="container empty-state">
        <div>📦</div><h2>Belum ada pesanan</h2><p className="muted">Pesanan yang Anda buat akan muncul di sini beserta status dan chat dengan admin.</p>
        <button className="btn btn--primary" onClick={onShop} id="orders-ke-katalog">Lihat Katalog</button>
      </div>
    </section>
  )

  return (
    <section className="section page page--orders">
      <div className="container">
        <div className="section__head"><span className="eyebrow">Lacak Pesanan</span><h2>Pesanan Saya</h2><p>Pantau status pesanan dan chat langsung dengan admin Nyam Box.</p></div>
        <div className="orders-layout">
          <aside className="order-list">
            {mine.map(o => (
              <button key={o.kode} id={`order-${o.kode}`} className={`order-item ${o.kode === order.kode ? 'on' : ''}`} onClick={() => setSel(o.kode)}>
                <div><b>{o.kode}</b>{o.unreadCustomer > 0 && <span className="unread">{o.unreadCustomer}</span>}</div>
                <small>{fmtDate(o.createdAt)} · {rupiah(o.t.total)}</small>
                <span className={statusClass(o.status)}>{o.status}</span>
              </button>
            ))}
          </aside>
          <div className="order-detail panel">
            <div className="order-detail__top">
              <div><h3>{order.kode}</h3><small className="muted">Dibuat {fmtDate(order.createdAt)} {fmtTime(order.createdAt)}</small></div>
              <span className={statusClass(order.status)}>{order.status}</span>
            </div>
            <StatusTracker order={order} />
            <ReceivedButton order={order} />
            <OrderReceipt order={order} />
          </div>
          <Chat order={order} me="customer" />
        </div>
      </div>
    </section>
  )
}
