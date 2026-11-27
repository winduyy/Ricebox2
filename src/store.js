import { useEffect, useState } from 'react'

/*
 * "Database" sederhana berbasis localStorage.
 * Sinkron real-time antar tab browser (tab pelanggan & tab admin)
 * melalui event `storage`. Untuk produksi, ganti dengan backend (mis. REST API / database).
 */
const KEY = 'ricebox-orders'
const MY_KEY = 'ricebox-my-orders'
const EVT = 'ricebox-orders-change'

export const STATUSES = ['Pesanan Dibuat', 'Diantar', 'Selesai']
export const STATUS_INFO = {
  'Pesanan Dibuat': { icon: '🧾', desc: 'Pesanan diterima & sedang disiapkan dapur' },
  'Diantar': { icon: '🛵', desc: 'Kurir sedang menuju lokasi Anda' },
  'Selesai': { icon: '🎉', desc: 'Pesanan telah diterima. Selamat makan!' },
}
export const CANCELLED = 'Dibatalkan'

/*
 * Akun admin (demo). Untuk produksi, autentikasi WAJIB dilakukan di server/backend,
 * karena semua kode front-end bisa dilihat oleh siapa pun.
 */
export const ADMIN_ACCOUNT = { username: 'admin', password: 'admin123', name: 'Admin Nyam Box' }
export const ADMIN_PASSWORD = ADMIN_ACCOUNT.password
const AUTH_KEY = 'ricebox-admin-session'
export const adminLogin = (username, password, remember) => {
  if (username.trim().toLowerCase() !== ADMIN_ACCOUNT.username || password !== ADMIN_ACCOUNT.password) return false
  const session = JSON.stringify({ name: ADMIN_ACCOUNT.name, at: new Date().toISOString() })
  ;(remember ? localStorage : sessionStorage).setItem(AUTH_KEY, session)
  return true
}
export const getAdminSession = () => JSON.parse(sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY) || 'null')
export const adminLogout = () => { sessionStorage.removeItem(AUTH_KEY); localStorage.removeItem(AUTH_KEY) }

// Petakan status versi lama agar data lama di localStorage tetap tampil benar
const LEGACY = { 'Menunggu Konfirmasi': 'Pesanan Dibuat', 'Dikonfirmasi': 'Pesanan Dibuat', 'Diproses': 'Pesanan Dibuat', 'Dikirim': 'Diantar' }
const normalize = (o) => ({
  ...o,
  status: LEGACY[o.status] || o.status,
  chat: o.chat || [],
  history: (o.history || []).map(h => ({ ...h, status: LEGACY[h.status] || h.status })),
})

export const getOrders = () => JSON.parse(localStorage.getItem(KEY) || '[]').map(normalize)
const save = (orders) => { localStorage.setItem(KEY, JSON.stringify(orders)); window.dispatchEvent(new Event(EVT)) }
export const getMyCodes = () => JSON.parse(localStorage.getItem(MY_KEY) || '[]')

const now = () => new Date().toISOString()
const msg = (from, text) => ({ id: Math.random().toString(36).slice(2), from, text, at: now() })

export function makeOrderCode() {
  const num = String(Date.now()).slice(-6)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const pick = () => chars[Math.floor(Math.random() * chars.length)]
  return `RBX-${num}-${pick()}${pick()}`
}

export function createOrder(data) {
  const order = {
    ...data,
    status: STATUSES[0],
    createdAt: now(),
    history: [{ status: STATUSES[0], at: now() }],
    chat: [
      msg('system', `Pesanan ${data.kode} dibuat.`),
      msg('admin', `Halo ${data.nama}! 👋 Terima kasih sudah memesan di Nyam Box. Pesanan Anda sudah kami terima dan sedang disiapkan dapur. Silakan tanya apa saja di sini ya.`),
    ],
    unreadAdmin: 1,
    unreadCustomer: 1,
  }
  save([order, ...getOrders()])
  localStorage.setItem(MY_KEY, JSON.stringify([data.kode, ...getMyCodes()]))
  return order
}

function update(kode, fn) {
  save(getOrders().map(o => (o.kode === kode ? fn(o) : o)))
}

export function sendMessage(kode, from, text) {
  update(kode, o => ({
    ...o,
    chat: [...o.chat, msg(from, text)],
    unreadAdmin: from === 'customer' ? (o.unreadAdmin || 0) + 1 : o.unreadAdmin,
    unreadCustomer: from === 'admin' ? (o.unreadCustomer || 0) + 1 : o.unreadCustomer,
  }))
}

export function setStatus(kode, status) {
  update(kode, o => ({
    ...o,
    status,
    history: [...(o.history || []), { status, at: now() }],
    chat: [...o.chat, msg('system', `Status pesanan: ${STATUS_INFO[status]?.icon || '❌'} ${status}`)],
    unreadCustomer: (o.unreadCustomer || 0) + 1,
  }))
}

export function markRead(kode, who) {
  const o = getOrders().find(x => x.kode === kode)
  const field = who === 'admin' ? 'unreadAdmin' : 'unreadCustomer'
  if (o && o[field]) update(kode, x => ({ ...x, [field]: 0 }))
}

export function deleteOrder(kode) {
  save(getOrders().filter(o => o.kode !== kode))
}

/** Hook: daftar pesanan yang selalu up-to-date (termasuk dari tab lain). */
export function useOrders() {
  const [orders, setOrders] = useState(getOrders)
  useEffect(() => {
    const f = () => setOrders(getOrders())
    window.addEventListener(EVT, f)
    window.addEventListener('storage', f)
    return () => { window.removeEventListener(EVT, f); window.removeEventListener('storage', f) }
  }, [])
  return orders
}

export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

const BAYAR = { transfer: 'Transfer Bank', qris: 'QRIS', cod: 'Bayar di Tempat (COD)' }
export const bayarLabel = (b) => BAYAR[b] || b
export const statusClass = (s) => 'st st--' + s.split(' ').pop().toLowerCase()
