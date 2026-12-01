import { WA_NUMBER, BANK_INFO, rupiah, itemDisplayName, addonLabel } from './data'
import { OrderReceipt } from './OrderReceipt'
import { bayarLabel } from './store'

function Success({ order, onHome, onOrders, onTestimoni }) {
  const msg = [
    `Halo Nyam Box, saya ingin konfirmasi pre-order *${order.kode}*`,
    `--------------------------------`,
    ...order.items.map(i => {
      const nameWithDrinks = itemDisplayName(i)
      let opts = ''
      if (i.cat === 'Minuman') {
        const dOpts = [i.iceLevel, i.sugarLevel].filter(Boolean)
        opts = dOpts.length ? ` (${dOpts.join(', ')})` : ''
      } else if (i.addons && i.addons.length) {
        opts = ` (${addonLabel(i.addons)})`
      }
      return `• ${nameWithDrinks} x${i.qty}${opts}`
    }),
    `--------------------------------`,
    `Total: ${rupiah(order.t.total)}`,
    `Nama: ${order.nama}${order.label ? ` | Label: ${order.label}` : ''}`,
    `Antar: ${order.tanggal} jam ${order.jam}`,
    `Alamat: ${order.alamat}`,
    `Bayar: ${bayarLabel(order.bayar)}`,
    order.catatan && `Catatan: ${order.catatan}`,
  ].filter(Boolean).join('\n')

  return (
    <section className="section success">
      <div className="container">
        <div className="steps steps--center">
          {['Keranjang', 'Data Pengiriman', 'Selesai'].map((s, i) => (
            <span key={s} className="on">
              <i>{i < 2 ? '✓' : i + 1}</i>
              {s}
            </span>
          ))}
        </div>
        <div className="panel success__card">
          <div className="success__ic">✓</div>
          <h2>Pesanan Berhasil Dibuat!</h2>
          <p className="muted">
            Satu langkah lagi! Silakan klik tombol di bawah untuk mengirim konfirmasi pesanan langsung ke WhatsApp kami.
          </p>
          <div className="code">{order.kode}</div>

          <a
            className="btn btn--wa btn--lg w100"
            id="konfirmasi-wa"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(msg)}`}
            style={{
              fontSize: '1.05rem',
              padding: '14px 20px',
              fontWeight: '700',
              margin: '14px 0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            <span>💬</span> Kirim Konfirmasi ke WhatsApp
          </a>

          {order.bayar === 'transfer' && (
            <div className="info">
              🏦 Transfer ke <b>{BANK_INFO}</b> sebesar <b>{rupiah(order.t.total)}</b>, lalu kirim bukti transfer melalui WhatsApp.
            </div>
          )}
          {order.bayar === 'qris' && (
            <div className="info">📱 Kode QRIS akan dikirimkan oleh admin kami melalui chat WhatsApp.</div>
          )}
          {order.bayar === 'cod' && (
            <div className="info">💵 Pembayaran tunai (COD) disiapkan saat pesanan tiba di lokasi Anda.</div>
          )}

          <OrderReceipt order={order} />

          {/* Ajakan Menulis Testimoni */}
          <div className="testi-prompt-box">
            <div className="testi-prompt-header">
              <span className="testi-prompt-star">⭐</span>
              <div>
                <h4>Bagikan Pengalaman Anda</h4>
                <p className="muted small">Puas dengan kemudahan memesan? Tulis ulasan singkat untuk membantu pelanggan lain!</p>
              </div>
            </div>
            <a
              href="#/testimoni"
              className="btn btn--ghost btn--sm w100"
              id="success-tulis-testimoni"
              onClick={e => { if (onTestimoni) { e.preventDefault(); onTestimoni() } }}
            >
              ✍️ Tulis Testimoni Sekarang
            </a>
          </div>

          <div className="success__actions">
            {onOrders && (
              <button type="button" className="btn btn--primary" onClick={onOrders} id="success-lihat-pesanan">
                📦 Pantau Pesanan
              </button>
            )}
            <button type="button" className="btn btn--ghost" onClick={onHome} id="kembali-beranda">
              ← Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

export default Success
