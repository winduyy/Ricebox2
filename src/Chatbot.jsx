import { useEffect, useRef, useState } from 'react'
import { MENU, rupiah, ONGKIR, FREE_ONGKIR_MIN, DISKON_MIN_BOX, DISKON_PERSEN, WA_NUMBER } from './data'
import { getOrders, getMyCodes, fmtDate } from './store'

/*
 * Ricebot — asisten virtual berbasis aturan (rule-based), berjalan 100% di browser.
 * Bisa menjawab pertanyaan menu, harga, rekomendasi, ongkir, diskon, pembayaran,
 * jam operasional, cara pesan, dan melacak status pesanan dari kode RBX-xxxxxx.
 */

const BOXES = MENU.filter(m => !m.extra)
const SUGGEST = ['🔥 Menu terlaris', '🌶️ Yang pedas', '💸 Di bawah 20rb', '📝 Cara pesan', '🚚 Info ongkir', '🎁 Ada promo?']
const GENERIC = new Set(['ricebox', 'rice', 'bowl', 'ayam', 'sambal', 'saus', 'paket', 'acara', 'extra', '600ml', 'manis', 'segar'])

const has = (q, ...words) => words.some(w => q.includes(w))
const top = (arr, n = 3) => arr.slice(0, n)
const byScore = (a, b) => b.sold * b.rating - a.sold * a.rating

function orderReply(o) {
  return {
    text: `📦 Pesanan **${o.kode}** atas nama ${o.nama}\nJadwal antar: ${fmtDate(o.tanggal)} · ${o.jam}\nTotal: ${rupiah(o.t.total)}\n\nSilakan konfirmasi pesanan via WhatsApp ya!`,
    actions: [{ label: 'Konfirmasi via WhatsApp', href: `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`Halo Nyam Box, saya mau konfirmasi pesanan ${o.kode}`)}` }],
  }
}

function answer(raw) {
  const q = raw.toLowerCase().trim()

  // 1. Lacak pesanan
  const code = q.match(/rbx-?\d{4,}(?:-?[a-z]{2})?/i)
  if (code) {
    const rawCode = code[0].toUpperCase().replace(/^RBX-?/, 'RBX-')
    const k = rawCode.replace(/^(RBX-\d+)([A-Z]{2})$/, '$1-$2')
    const o = getOrders().find(x => x.kode === k)
    return o ? orderReply(o) : { text: `Maaf, pesanan dengan kode **${k}** tidak ditemukan 😕. Pastikan kodenya benar ya (contoh: RBX-482915-QK).` }
  }
  if (has(q, 'pesanan saya', 'cek pesanan', 'lacak', 'status', 'sudah sampai', 'dimana pesanan', 'di mana pesanan', 'kapan sampai')) {
    const codes = getMyCodes()
    const mine = getOrders().filter(o => codes.includes(o.kode))
    if (!mine.length) return {
      text: 'Nyam Box melayani pre-order lewat katalog dan konfirmasi langsung ke WhatsApp kami di 0831-7582-5081.',
      actions: [{ label: 'Lihat Katalog', go: 'katalog' }, { label: 'Chat WhatsApp', href: `https://wa.me/${WA_NUMBER}` }]
    }
    const r = orderReply(mine[0])
    return r
  }

  // 2. Sapaan & basa-basi
  if (/^(halo|hai|hi|hello|hallo|p|pagi|siang|sore|malam|assalamu.*|permisi)\b/.test(q) && q.length < 25)
    return { text: 'Halo! 👋 Saya **Nyambot**, asisten virtual Nyam Box. Mau cari menu, cek harga, atau lacak pesanan?' }
  if (has(q, 'terima kasih', 'makasih', 'thanks', 'thx', 'tengkyu'))
    return { text: 'Sama-sama! 😊 Selamat menikmati sajian Nyam Box. Ada lagi yang bisa saya bantu?' }

  // 3. Informasi toko
  if (has(q, 'ongkir', 'ongkos', 'biaya kirim', 'pengiriman', 'gratis kirim', 'free'))
    return { text: `🚚 Ongkir flat **${rupiah(ONGKIR)}**.\nGRATIS ongkir untuk pesanan di atas **${rupiah(FREE_ONGKIR_MIN)}** (setelah diskon).` }
  if (has(q, 'diskon', 'promo', 'potongan', 'voucher', 'grosir'))
    return { text: `🎁 Diskon grosir **${DISKON_PERSEN}%** otomatis untuk pemesanan minimal **${DISKON_MIN_BOX} box** ricebox (minuman & pelengkap tidak dihitung). Plus gratis ongkir di atas ${rupiah(FREE_ONGKIR_MIN)}!`, actions: [{ label: 'Belanja sekarang', go: 'katalog' }] }
  if (has(q, 'bayar', 'pembayaran', 'transfer', 'qris', 'cod', 'rekening', 'e-wallet', 'gopay', 'ovo', 'dana'))
    return { text: '💳 Metode pembayaran:\n• 🏦 Transfer Bank (BCA / BRI / Mandiri)\n• 📱 QRIS (semua e-wallet)\n• 💵 Bayar di tempat (COD) saat box tiba' }
  if (has(q, 'jam', 'buka', 'tutup', 'operasional', 'libur'))
    return { text: '🕖 Jam operasional: **Senin – Sabtu, 06.00 – 19.00 WIB**.\nJam antar tersedia: 07:00, 09:00, 11:30, 13:00, 16:00, 18:00.' }
  if (has(q, 'hari ini', 'mendadak', 'h-1', 'kapan pesan', 'besok', 'dadakan'))
    return { text: '📅 Nyam Box menggunakan sistem **pre-order minimal H-1**, agar lauk dimasak fresh di pagi hari pengantaran. Jadi pesan hari ini untuk diantar besok ya!' }
  if (has(q, 'cara pesan', 'cara order', 'gimana pesan', 'bagaimana pesan', 'cara beli', 'how'))
    return { text: '📝 Cara pesan:\n1. Pilih menu di Katalog\n2. Atur jumlah & pelengkap di keranjang\n3. Isi data pengiriman (minimal H-1)\n4. Buat pesanan & klik **Kirim Konfirmasi ke WhatsApp**\n5. Pesanan langsung kami proses dan siap diantar!', actions: [{ label: 'Buka Katalog', go: 'katalog' }] }
  if (has(q, 'kontak', 'admin', 'cs', 'whatsapp', 'wa ', 'nomor', 'telepon', 'alamat toko', 'lokasi'))
    return { text: '📞 WhatsApp: 0831-7582-5081\n📍 Jl. Contoh No. 12, Kota Anda\n📸 Instagram: @nyambox.id', actions: [{ label: 'Chat WhatsApp', href: `https://wa.me/${WA_NUMBER}` }] }
  if (has(q, 'halal'))
    return { text: '✅ Semua bahan di Nyam Box halal dan dimasak di dapur kami sendiri setiap pagi.' }

  // 4. Rekomendasi menu
  const budget = q.match(/(\d+)\s*(rb|ribu|k|000)/)
  if (budget || has(q, 'murah', 'hemat', 'budget', 'termurah', 'kantong')) {
    const max = budget ? +budget[1] * (budget[2] === '000' ? 1000 : 1000) : 20000
    const l = BOXES.filter(m => m.price <= max).sort((a, b) => a.price - b.price)
    return l.length
      ? { text: `💸 Ricebox dengan harga ≤ ${rupiah(max)}:`, menus: top(l, 4) }
      : { text: `Maaf, belum ada ricebox di bawah ${rupiah(max)}. Menu termurah kami:`, menus: top([...BOXES].sort((a, b) => a.price - b.price), 2) }
  }
  if (has(q, 'tidak pedas', 'gak pedas', 'nggak pedas', 'ga pedas', 'anak'))
    return { text: '😊 Pilihan yang tidak terlalu pedas (sambal bisa dipisah lewat catatan):', menus: top(BOXES.filter(m => m.spicy <= 1).sort(byScore)) }
  if (has(q, 'pedas', 'spicy', 'cabai', 'cabe', 'level'))
    return { text: '🌶️ Buat pencinta pedas, coba ini:', menus: top(BOXES.filter(m => m.spicy >= 2).sort((a, b) => b.spicy - a.spicy || byScore(a, b))) }
  if (has(q, 'acara', 'rapat', 'meeting', 'syukuran', 'arisan', 'kantor', 'banyak', 'event', 'seminar', 'paket'))
    return { text: `🎉 Untuk acara & rapat, Paket Rapat (5 Box) dan Paket Lengkap paling diminati. Pesan ≥ ${DISKON_MIN_BOX} box langsung dapat diskon ${DISKON_PERSEN}%, dan nama bisa dicetak di label box!`, menus: top([BOXES.find(m => m.cat === 'Paket'), ...BOXES.filter(m => m.cat !== 'Paket').sort(byScore)].filter(Boolean), 3) }
  if (has(q, 'sehat', 'diet', 'kalori'))
    return { text: '🥗 Pilihan yang lebih ringan:', menus: [MENU.find(m => m.id === 8), MENU.find(m => m.id === 3), MENU.find(m => m.id === 104)].filter(Boolean) }
  if (has(q, 'terlaris', 'rekomendasi', 'rekomen', 'favorit', 'enak', 'best', 'populer', 'saran', 'bingung'))
    return { text: '🔥 Menu paling laris & disukai pelanggan:', menus: top([...BOXES].sort(byScore)) }

  // 5. Nama menu spesifik
  const hit = MENU.filter(m => m.name.toLowerCase().split(/\s+/).some(w => w.length > 3 && !GENERIC.has(w) && q.includes(w)))
  if (hit.length) return { text: hit.length === 1 ? `Ini dia ${hit[0].name}! ${hit[0].desc}` : 'Ini menu yang cocok dengan pencarian Anda:', menus: top(hit, 4) }

  // 6. Kategori
  const cats = { paket: 'Paket', combo: 'Paket', ayam: 'Ayam', telur: 'Telur', seafood: 'Seafood', laut: 'Seafood', minum: 'Minuman', 'es ': 'Minuman', haus: 'Minuman', pelengkap: 'Pelengkap', dessert: 'Pelengkap', camilan: 'Pelengkap' }
  const cat = Object.entries(cats).find(([k]) => q.includes(k))
  if (cat) return { text: `Menu kategori **${cat[1]}**:`, menus: top(MENU.filter(m => m.cat === cat[1]).sort(byScore), 4) }

  if (has(q, 'menu', 'daftar', 'katalog', 'harga', 'jual', 'ada apa'))
    return { text: `🍱 Kami punya ${BOXES.length} pilihan ricebox mulai ${rupiah(Math.min(...BOXES.map(m => m.price)))}, plus minuman & pelengkap. Ini beberapa favorit:`, menus: top([...BOXES].sort(byScore), 4), actions: [{ label: 'Lihat semua menu', go: 'katalog' }] }

  return { text: 'Hmm, saya belum paham maksudnya 🤔. Coba tanyakan tentang menu, harga, rekomendasi, ongkir, promo, pembayaran, atau ketik kode pesanan Anda.', suggest: true }
}

/** Render teks dengan **tebal** dan baris baru */
const Rich = ({ text }) => text.split('\n').map((line, i) => (
  <span key={i}>{line.split(/(\*\*[^*]+\*\*)/).map((p, j) => p.startsWith('**') ? <b key={j}>{p.slice(2, -2)}</b> : p)}<br /></span>
))

const WELCOME = { from: 'bot', text: 'Halo! 👋 Saya **Nyambot**, asisten virtual Nyam Box.\nSaya bisa bantu cari menu, kasih rekomendasi, info ongkir & promo, sampai lacak pesanan Anda. Mau mulai dari mana?', suggest: true }

export default function Chatbot({ onPick, onQuick, go }) {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState([WELCOME])
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [teaser, setTeaser] = useState(false)
  const [unread, setUnread] = useState(1)
  const end = useRef(null)
  const input = useRef(null)
  const openRef = useRef(open)
  const replyTimerRef = useRef(null)

  useEffect(() => { openRef.current = open }, [open])
  useEffect(() => () => { if (replyTimerRef.current) clearTimeout(replyTimerRef.current) }, [])
  useEffect(() => { const t = setTimeout(() => setTeaser(true), 4000); return () => clearTimeout(t) }, [])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [msgs, typing, open])
  const toggle = (v) => {
    const next = v ?? !open
    setOpen(next)
    if (next) { setUnread(0); setTeaser(false); setTimeout(() => input.current?.focus(), 250) }
  }

  const send = (raw) => {
    const v = (raw ?? text).replace(/^[^\w\d]+\s*/u, '').trim() || (raw ?? text).trim()
    if (!v || typing) return
    setMsgs(m => [...m, { from: 'user', text: (raw ?? text).trim() }])
    setText('')
    setTyping(true)
    replyTimerRef.current = setTimeout(() => {
      replyTimerRef.current = null
      setMsgs(m => [...m, { from: 'bot', ...answer(v) }])
      setTyping(false)
      if (!openRef.current) setUnread(u => u + 1)
    }, 500 + Math.min(v.length * 15, 600))
  }

  const resetChat = () => {
    if (replyTimerRef.current) {
      clearTimeout(replyTimerRef.current)
      replyTimerRef.current = null
    }
    setTyping(false)
    setMsgs([WELCOME])
  }

  const act = (a) => {
    if (a.href) return window.open(a.href, '_blank', 'noreferrer')
    go(a.go); setOpen(false)
  }
  const pick = (m) => { if (m.cat === 'Pelengkap') onQuick(m); else { onPick(m); setOpen(false) } }

  return (
    <>
      {teaser && !open && (
        <div className="bot-teaser" id="chatbot-teaser">
          <button type="button" className="bot-teaser__open" onClick={() => toggle(true)}>
            👋 Bingung pilih menu? Tanya Nyambot!
          </button>
          <button type="button" className="bot-teaser__close" onClick={() => setTeaser(false)} aria-label="Tutup">✕</button>
        </div>
      )}
      <button type="button" className={`bot-fab ${open ? 'is-open' : ''}`} onClick={() => toggle()} id="chatbot-toggle" aria-label={open ? 'Tutup chatbot' : 'Buka chatbot'}>
        <span className="bot-fab__ic">{open ? '✕' : '🤖'}</span>
        {!open && unread > 0 && <span className="bot-fab__badge">{unread}</span>}
      </button>

      <div className={`bot ${open ? 'bot--open' : ''}`} role="dialog" aria-label="Nyambot">
        <header className="bot__head">
          <span className="bot__avatar">🤖</span>
          <div><b>Nyambot</b><small><i className="dot" /> Asisten virtual · selalu online</small></div>
          <button type="button" onClick={resetChat} title="Mulai ulang" id="chatbot-reset" aria-label="Mulai ulang chat">↻</button>
        </header>

        <div className="bot__body">
          {msgs.map((m, i) => (
            <div key={i} className={`bot-msg bot-msg--${m.from}`}>
              {m.from === 'bot' && <span className="bot-msg__av">🤖</span>}
              <div className="bot-msg__col">
                <div className="bot-msg__bubble"><Rich text={m.text} /></div>
                {m.menus && (
                  <div className="bot-menus">
                    {m.menus.map(x => (
                      <div key={x.id} className="bot-menu">
                        {x.img ? <img src={x.img} alt={x.name} /> : <span className="receipt__emoji">{x.emoji || '🍱'}</span>}
                        <div><b>{x.name}</b><small>⭐ {x.rating} · {rupiah(x.price)}</small></div>
                        <button type="button" onClick={() => pick(x)} id={`bot-pick-${x.id}-${i}`}>{x.cat === 'Pelengkap' ? '+ Tambah' : 'Pilih'}</button>
                      </div>
                    ))}
                  </div>
                )}
                {m.actions && <div className="bot-actions">{m.actions.map(a => <button type="button" key={a.label} onClick={() => act(a)}>{a.label} →</button>)}</div>}
                {m.suggest && i === msgs.length - 1 && (
                  <div className="bot-suggest">{SUGGEST.map(s => <button type="button" key={s} onClick={() => send(s)}>{s}</button>)}</div>
                )}
              </div>
            </div>
          ))}
          {typing && <div className="bot-msg bot-msg--bot"><span className="bot-msg__av">🤖</span><div className="bot-msg__bubble bot-typing"><i /><i /><i /></div></div>}
          <div ref={end} />
        </div>

        {!msgs[msgs.length - 1]?.suggest && (
          <div className="bot__chips">{SUGGEST.map(s => <button type="button" key={s} onClick={() => send(s)}>{s}</button>)}</div>
        )}
        <form className="bot__input" onSubmit={e => { e.preventDefault(); send() }}>
          <input ref={input} id="chatbot-input" value={text} onChange={e => setText(e.target.value)} placeholder="Tanya menu, ongkir, atau kode pesanan..." autoComplete="off" />
          <button type="submit" id="chatbot-send" disabled={!text.trim() || typing} aria-label="Kirim">➤</button>
        </form>
      </div>
    </>
  )
}
