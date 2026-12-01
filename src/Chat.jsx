import { useEffect, useRef, useState } from 'react'
import { sendMessage, retryMessage, markRead, fmtTime } from './store'

const QUICK = {
  customer: ['Pesanan saya sudah sampai mana?', 'Bisa ganti jam antar?', 'Sambalnya tolong dipisah ya', 'Sudah transfer, mohon dicek 🙏'],
  admin: ['Pesanan Anda sudah dibuat & sedang disiapkan 🧾', 'Kurir sedang menuju lokasi Anda 🛵', 'Pesanan sudah selesai, selamat makan! 🎉', 'Pembayaran sudah kami terima, terima kasih!'],
}

export default function Chat({ order, me, title }) {
  const [text, setText] = useState('')
  const end = useRef(null)
  const inputRef = useRef(null)
  const other = me === 'admin' ? 'customer' : 'admin'

  useEffect(() => { markRead(order.kode, me) }, [order.kode, order.chat.length, me])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [order.chat.length])

  const send = (t) => {
    const v = (t ?? text).trim()
    if (!v) {
      inputRef.current?.focus()
      return
    }
    setText('')
    sendMessage(order.kode, me, v).catch(() => {})
  }

  return (
    <div className="chat">
      <div className="chat__head">
        <span className="chat__avatar">{other === 'admin' ? '🍱' : order.nama[0]?.toUpperCase()}</span>
        <div>
          <b>{title || (other === 'admin' ? 'Admin Nyam Box' : order.nama)}</b>
          <small><i className="dot" /> Online · {order.kode}</small>
        </div>
      </div>
      <div className="chat__body">
        {order.chat.map(m => m.from === 'system'
          ? <div key={m.id} className="chat__sys">{m.text} · {fmtTime(m.at)}</div>
          : (
            <div key={m.id} className={`bubble ${m.from === me ? 'bubble--me' : ''} ${m.failed ? 'bubble--failed' : ''}`}>
              <p>{m.text}</p>
              <time>
                {m.pending ? 'Mengirim…' : m.failed ? 'Gagal terkirim' : `${fmtTime(m.at)}${m.from === me ? ' ✓✓' : ''}`}
              </time>
              {m.failed && (
                <button
                  type="button"
                  className="link"
                  style={{ fontSize: '.74rem', marginTop: 4, color: '#fff', textDecoration: 'underline' }}
                  onClick={() => retryMessage(order.kode, m).catch(() => {})}
                >
                  ↻ Kirim ulang
                </button>
              )}
            </div>
          ))}
        <div ref={end} />
      </div>
      <div className="chat__quick">
        {QUICK[me].map(q => <button type="button" key={q} onClick={() => send(q)}>{q}</button>)}
      </div>
      <form className="chat__input" onSubmit={e => { e.preventDefault(); send() }}>
        <input ref={inputRef} id={`chat-input-${me}`} value={text} onChange={e => setText(e.target.value)} placeholder="Tulis pesan..." />
        <button className="btn btn--primary" id={`chat-send-${me}`} type="submit">Kirim ➤</button>
      </form>
    </div>
  )
}
