import { useState } from 'react'
import Chat from './Chat'
import { useOrders, getMyCodes, setStatus, STATUSES, STATUS_INFO, CANCELLED, fmtDate, fmtTime, bayarLabel, statusClass } from './store'
import { rupiah, DISKON_PERSEN, itemDisplayName, itemSubLabel } from './data'
const fmtLongDate = (d) => new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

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

/** Rincian lengkap pesanan: item, biaya, pengiriman, pembayaran */
export function OrderReceipt({ order }) {
  const t = order.t
  return (
    <div className="receipt">
      <h4>🍱 Rincian Pesanan</h4>
      <div className="receipt__items">
        {order.items.map(i => (
          <div key={i.key} className="receipt__item">
            {i.img ? <img src={i.img} alt={i.name} /> : <span className="receipt__emoji">{i.emoji || '🍱'}</span>}
            <div className="receipt__info">
              <b>{itemDisplayName(i)}</b>
              <small>{itemSubLabel(i)}{i.note && ` · “${i.note}”`}</small>
              <small>{i.qty} × {rupiah(i.unit)}</small>
            </div>
            <b className="receipt__price">{rupiah(i.unit * i.qty)}</b>
          </div>
        ))}
      </div>
      <div className="summary">
        <div><span>Subtotal ({t.boxes} box{t.items - t.boxes > 0 ? ` + ${t.items - t.boxes} item` : ''})</span><span>{rupiah(t.subtotal)}</span></div>
        {t.diskon > 0 && <div className="green"><span>Diskon grosir {DISKON_PERSEN}%</span><span>−{rupiah(t.diskon)}</span></div>}
        <div><span>Ongkir</span><span>{t.ongkir === 0 ? <em className="green">GRATIS</em> : rupiah(t.ongkir)}</span></div>
        <div className="total"><span>Total</span><span>{rupiah(t.total)}</span></div>
      </div>

      <h4>🚚 Pengiriman</h4>
      <dl className="receipt__meta">
        <dt>Penerima</dt><dd>{order.nama} · {order.wa}</dd>
        {order.label && <><dt>Label box</dt><dd>{order.label}</dd></>}
        <dt>Jadwal</dt><dd>{fmtLongDate(order.tanggal)} · {order.jam}</dd>
        <dt>Alamat</dt><dd>{order.alamat}</dd>
        {order.catatan && <><dt>Catatan</dt><dd>{order.catatan}</dd></>}
        <dt>Pembayaran</dt><dd>{bayarLabel(order.bayar)}</dd>
      </dl>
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
