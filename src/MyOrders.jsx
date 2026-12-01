import { useState } from 'react'
import Chat from './Chat'
import { OrderReceipt } from './OrderReceipt'
import { useOrders, claimOrder, setStatus, STATUSES, STATUS_INFO, CANCELLED, fmtDate, fmtTime, statusClass } from './store'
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
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (order.status !== 'Diantar') return null
  return (
    <div>
      <button
        type="button"
        className="btn btn--primary w100"
        id={`terima-${order.kode}`}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setErr('')
          try {
            await setStatus(order.kode, 'Selesai', false)
          } catch (error) {
            setErr(error.message || 'Gagal memperbarui status pesanan.')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Menyimpan…' : '✅ Pesanan Sudah Saya Terima'}
      </button>
      {err && <small className="err" style={{ display: 'block', marginTop: 6 }}>⚠️ {err}</small>}
    </div>
  )
}

function ClaimOrderForm({ onClaimed }) {
  const [kode, setKode] = useState('')
  const [wa, setWa] = useState('')
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!kode.trim() || !wa.trim()) {
      setErr('Kode pesanan dan nomor WhatsApp wajib diisi.')
      return
    }
    setLoading(true); setErr(''); setOk('')
    try {
      const ord = await claimOrder(kode.trim(), wa.trim())
      setKode(''); setWa('')
      setOk(`Pesanan ${ord.kode} ditemukan!`)
      if (onClaimed) onClaimed(ord.kode)
      setTimeout(() => setOk(''), 4000)
    } catch (error) {
      setErr(error.message || 'Kode atau nomor WhatsApp tidak cocok.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="panel" style={{ marginBottom: 20 }}>
      <h4>🔍 Cari Pesanan Saya</h4>
      <p className="muted small" style={{ marginBottom: 10 }}>
        Buka pesanan dari perangkat atau browser lain dengan memasukkan kode pesanan dan nomor WhatsApp.
      </p>
      {ok && <div className="testi-alert-success" style={{ marginBottom: 10 }}>✅ {ok}</div>}
      <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          id="claim-kode"
          className="input"
          placeholder="Kode pesanan (mis. RBX-482915-QK)"
          value={kode}
          onChange={e => setKode(e.target.value)}
          style={{ flex: '1 1 180px' }}
        />
        <input
          id="claim-wa"
          className="input"
          placeholder="Nomor WhatsApp (mis. 0812xxxx)"
          value={wa}
          onChange={e => setWa(e.target.value)}
          inputMode="tel"
          style={{ flex: '1 1 150px' }}
        />
        <button className="btn btn--primary" type="submit" disabled={loading} id="btn-cari-pesanan">
          {loading ? 'Mencari…' : 'Cari Pesanan'}
        </button>
      </form>
      {err && <small className="err" style={{ display: 'block', marginTop: 8 }}>{err}</small>}
    </div>
  )
}

export default function MyOrders({ initial, onShop }) {
  const { orders, loading, error } = useOrders()
  const [sel, setSel] = useState(initial || null)
  const order = orders.find(o => o.kode === sel) || orders[0]

  return (
    <section className="section page page--orders">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Lacak Pesanan</span>
          <h2>Pesanan Saya</h2>
          <p>Pantau status pesanan dan chat langsung dengan admin Nyam Box.</p>
        </div>

        {error && (
          <div className="conn-banner" role="status">
            ⚠️ {error}
          </div>
        )}

        <ClaimOrderForm onClaimed={(kode) => setSel(kode)} />

        {loading ? (
          <div className="panel" style={{ padding: 24 }}>
            <div className="skeleton-row" />
            <div className="skeleton-row" />
            <div className="skeleton-row" style={{ width: '65%' }} />
          </div>
        ) : !orders.length ? (
          <div className="empty-state panel">
            <div>📦</div>
            <h2>Belum ada pesanan</h2>
            <p className="muted">Pesanan yang Anda buat akan muncul di sini beserta status dan chat dengan admin.</p>
            <button type="button" className="btn btn--primary" onClick={onShop} id="orders-ke-katalog">Lihat Katalog</button>
          </div>
        ) : (
          <div className="orders-layout">
            <aside className="order-list">
              {orders.map(o => (
                <button type="button" key={o.kode} id={`order-${o.kode}`} className={`order-item ${o.kode === order?.kode ? 'on' : ''}`} onClick={() => setSel(o.kode)}>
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
        )}
      </div>
    </section>
  )
}
