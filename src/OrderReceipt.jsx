import { rupiah, DISKON_PERSEN, itemDisplayName, itemSubLabel } from './data'
import { bayarLabel } from './store'

const fmtLongDate = (d) => new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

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

      <h4>🚚 Data Pengiriman</h4>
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
export default OrderReceipt
