import { useEffect, useState, useCallback } from 'react'
import { api } from './api'
import { STATUSES, STATUS_INFO, CANCELLED } from '../shared/pricing.js'

export { STATUSES, STATUS_INFO, CANCELLED }

const MY_KEY = 'ricebox-my-orders'
const LEGACY_ORDERS_KEY = 'ricebox-orders'

/* ───────── Penyimpanan token pesanan pelanggan di localStorage ───────── */

/**
 * Baca daftar { kode, token } milik perangkat ini.
 * Otomatis memigrasikan format lama (array string kode) ke format objek.
 */
export function getMyOrderTokens() {
  try {
    const raw = JSON.parse(localStorage.getItem(MY_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    let migrated = false
    const list = raw
      .map((item) => {
        if (typeof item === 'string') {
          migrated = true
          return { kode: item, token: null }
        }
        if (item && typeof item === 'object' && item.kode) {
          return { kode: String(item.kode), token: item.token || null }
        }
        return null
      })
      .filter(Boolean)
    if (migrated) localStorage.setItem(MY_KEY, JSON.stringify(list))
    return list
  } catch {
    return []
  }
}

export function getMyCodes() {
  return getMyOrderTokens().map((x) => x.kode)
}

function saveOrderToken(kode, token) {
  const list = getMyOrderTokens().filter((x) => x.kode !== kode)
  const next = [{ kode, token }, ...list].slice(0, 50)
  localStorage.setItem(MY_KEY, JSON.stringify(next))
}

function findTokenForKode(kode) {
  return getMyOrderTokens().find((x) => x.kode === kode)?.token || null
}

function buildTokensHeader() {
  return getMyOrderTokens()
    .filter((x) => x.kode && x.token)
    .slice(0, 50)
    .map((x) => `${x.kode}:${x.token}`)
    .join(',')
}

/* ───────── Cache reaktif in-memory untuk sinkronisasi UI + Chatbot ───────── */

let cachedOrders = []
const storeListeners = new Set()
const orderStreamListeners = new Set()

export function subscribeOrderStream(fn) {
  orderStreamListeners.add(fn)
  return () => orderStreamListeners.delete(fn)
}

function notifyOrderStream(event, payload) {
  for (const fn of orderStreamListeners) fn(event, payload)
}

function notifyListeners() {
  for (const fn of storeListeners) fn(cachedOrders)
}

function upsertCachedOrder(order) {
  if (!order?.kode) return
  const idx = cachedOrders.findIndex((o) => o.kode === order.kode)
  if (idx >= 0) {
    // Pertahankan pesan gagal lokal yang belum terkirim
    const localFailed = (cachedOrders[idx].chat || []).filter((m) => m.failed || m.pending)
    const serverIds = new Set((order.chat || []).map((m) => m.id))
    const mergedChat = [...(order.chat || []), ...localFailed.filter((m) => !serverIds.has(m.id))]
    cachedOrders = cachedOrders.map((o, i) => (i === idx ? { ...order, chat: mergedChat } : o))
  } else {
    cachedOrders = [order, ...cachedOrders]
  }
  notifyListeners()
}

function appendMessageToCache(kode, message) {
  cachedOrders = cachedOrders.map((o) => {
    if (o.kode !== kode) return o
    const exists = (o.chat || []).some((m) => m.id === message.id)
    if (exists) return o
    return { ...o, chat: [...(o.chat || []), message] }
  })
  notifyListeners()
}

function removeFromCache(kode) {
  cachedOrders = cachedOrders.filter((o) => o.kode !== kode)
  notifyListeners()
}

/* ───────── Auth Admin (via Cookie HTTP-only) ───────── */

let currentAdmin = null
const authListeners = new Set()

function setAdminState(admin) {
  currentAdmin = admin
  for (const fn of authListeners) fn(admin)
}

export async function adminLogin(username, password, remember = false) {
  try {
    const res = await api.post('/api/admin/login', { username, password, remember })
    setAdminState(res.admin)
    return { ok: true, admin: res.admin }
  } catch (err) {
    return { ok: false, error: err.message || 'Login gagal' }
  }
}

export function getAdminSession() {
  return currentAdmin
}

export async function checkAdminSession() {
  try {
    const res = await api.get('/api/admin/me')
    setAdminState(res.admin)
    return res.admin
  } catch {
    setAdminState(null)
    return null
  }
}

export async function adminLogout() {
  try {
    await api.post('/api/admin/logout', {})
  } catch {
    // abaikan error jaringan saat logout
  }
  setAdminState(null)
}

export function useAdminAuth() {
  const [admin, setAdmin] = useState(currentAdmin)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    authListeners.add(setAdmin)
    let active = true
    checkAdminSession().finally(() => {
      if (active) setLoading(false)
    })
    return () => {
      active = false
      authListeners.delete(setAdmin)
    }
  }, [])

  return { admin, loading }
}

/* ───────── Order API Operations ───────── */

export function makeOrderCode() {
  const num = String(Date.now()).slice(-6)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const pick = () => chars[Math.floor(Math.random() * chars.length)]
  return `RBX-${num}-${pick()}${pick()}`
}

export async function createOrder(data) {
  const res = await api.post('/api/orders', data)
  if (res.order && res.customerToken) {
    saveOrderToken(res.order.kode, res.customerToken)
    upsertCachedOrder(res.order)
  }
  return res.order
}

export async function claimOrder(kode, wa) {
  const res = await api.post('/api/orders/claim', { kode, wa })
  if (res.order && res.customerToken) {
    saveOrderToken(res.order.kode, res.customerToken)
    upsertCachedOrder(res.order)
  }
  return res.order
}

export async function sendMessage(kode, from, text) {
  const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const optimistic = {
    id: tempId,
    from,
    text,
    at: new Date().toISOString(),
    pending: true,
    failed: false,
  }
  appendMessageToCache(kode, optimistic)

  try {
    let res
    if (from === 'admin') {
      res = await api.post(`/api/admin/orders/${encodeURIComponent(kode)}/messages`, { text })
    } else {
      const token = findTokenForKode(kode)
      res = await api.post(
        `/api/orders/${encodeURIComponent(kode)}/messages`,
        { text },
        { headers: token ? { 'X-Order-Token': token } : {} }
      )
    }

    // Ganti pesan optimistik dengan pesan resmi dari server
    cachedOrders = cachedOrders.map((o) => {
      if (o.kode !== kode) return o
      const chat = (o.chat || []).filter((m) => m.id !== tempId)
      if (res.message && !chat.some((m) => m.id === res.message.id)) {
        chat.push(res.message)
      }
      return { ...(res.order || o), chat }
    })
    notifyListeners()
    return res.message
  } catch (err) {
    // Tandai pesan gagal agar pengguna bisa "Kirim ulang"
    cachedOrders = cachedOrders.map((o) => {
      if (o.kode !== kode) return o
      return {
        ...o,
        chat: (o.chat || []).map((m) =>
          m.id === tempId ? { ...m, pending: false, failed: true } : m
        ),
      }
    })
    notifyListeners()
    throw err
  }
}

export async function retryMessage(kode, failedMsg) {
  cachedOrders = cachedOrders.map((o) =>
    o.kode === kode ? { ...o, chat: (o.chat || []).filter((m) => m.id !== failedMsg.id) } : o
  )
  notifyListeners()
  return sendMessage(kode, failedMsg.from, failedMsg.text)
}

export async function setStatus(kode, status, asAdmin = true) {
  let res
  if (asAdmin) {
    res = await api.post(`/api/admin/orders/${encodeURIComponent(kode)}/status`, { status })
  } else {
    const token = findTokenForKode(kode)
    res = await api.post(
      `/api/orders/${encodeURIComponent(kode)}/receive`,
      {},
      { headers: token ? { 'X-Order-Token': token } : {} }
    )
  }
  if (res.order) upsertCachedOrder(res.order)
  return res.order
}

export async function markRead(kode, who) {
  try {
    if (who === 'admin') {
      await api.post(`/api/admin/orders/${encodeURIComponent(kode)}/read`, {})
    } else {
      const token = findTokenForKode(kode)
      if (!token) return
      await api.post(
        `/api/orders/${encodeURIComponent(kode)}/read`,
        {},
        { headers: { 'X-Order-Token': token } }
      )
    }
    const field = who === 'admin' ? 'unreadAdmin' : 'unreadCustomer'
    cachedOrders = cachedOrders.map((o) => (o.kode === kode ? { ...o, [field]: 0 } : o))
    notifyListeners()
  } catch {
    // abaikan error markRead agar tidak mengganggu chat
  }
}

export async function archiveOrder(kode) {
  const res = await api.post(`/api/admin/orders/${encodeURIComponent(kode)}/archive`, {})
  removeFromCache(kode)
  return res.order
}

export async function restoreOrder(kode) {
  const res = await api.post(`/api/admin/orders/${encodeURIComponent(kode)}/restore`, {})
  removeFromCache(kode)
  return res.order
}

// Kompatibilitas nama ekspor lama: deleteOrder = soft delete (arsip)
export const deleteOrder = archiveOrder

export async function importLocalOrders() {
  const raw = localStorage.getItem(LEGACY_ORDERS_KEY)
  if (!raw) return { uploaded: 0, skipped: 0, failed: 0 }
  let list
  try {
    list = JSON.parse(raw)
  } catch {
    return { uploaded: 0, skipped: 0, failed: 0 }
  }
  if (!Array.isArray(list) || list.length === 0) return { uploaded: 0, skipped: 0, failed: 0 }
  return api.post('/api/admin/import', list)
}

export function exportOrdersUrl(format = 'json') {
  return `/api/admin/export?format=${format === 'csv' ? 'csv' : 'json'}`
}

export async function fetchSalesStats({ mode = 'week', metric = 'omzet', periods, includeArchived = false } = {}) {
  const params = new URLSearchParams({
    mode: mode === 'month' ? 'month' : 'week',
    metric: metric === 'count' ? 'count' : 'omzet',
  })
  if (periods) params.set('periods', String(periods))
  if (includeArchived) params.set('includeArchived', '1')
  return api.get(`/api/admin/stats/sales?${params.toString()}`)
}

export async function fetchSummaryStats() {
  return api.get('/api/admin/stats/summary')
}

/* ───────── Hook useOrders (SSE + Fallback Polling + Offline Banner) ───────── */

export function useOrders(opts = {}) {
  const { isAdmin = false, archived = false } = opts
  const [orders, setOrders] = useState(cachedOrders)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchOrders = useCallback(async () => {
    try {
      let data
      if (isAdmin) {
        data = await api.get(`/api/admin/orders?archived=${archived ? '1' : '0'}&limit=300`)
      } else {
        const hdr = buildTokensHeader()
        if (!hdr) {
          cachedOrders = []
          setOrders([])
          setLoading(false)
          setError(null)
          return
        }
        data = await api.get('/api/orders/mine', { headers: { 'X-Order-Tokens': hdr } })
      }
      cachedOrders = data.orders || []
      setOrders(cachedOrders)
      setError(null)
    } catch (err) {
      setError(err.message || 'Koneksi terputus, mencoba lagi…')
    } finally {
      setLoading(false)
    }
  }, [isAdmin, archived])

  useEffect(() => {
    const sync = (next) => setOrders([...next])
    storeListeners.add(sync)

    let stopped = false
    let es = null
    let reconnectTimer = null
    let pollTimer = null
    let backoffMs = 2000

    const startPolling = () => {
      if (pollTimer || stopped) return
      pollTimer = setInterval(() => {
        if (!stopped) fetchOrders()
      }, 5000)
    }

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
    }

    const connectSSE = async () => {
      if (stopped) return
      try {
        let streamUrl = '/api/stream'
        if (!isAdmin) {
          const tokens = getMyOrderTokens().filter((x) => x.kode && x.token)
          if (!tokens.length) return // belum ada pesanan di perangkat ini
          const { ticket } = await api.post('/api/orders/stream-ticket', { tokens })
          streamUrl = `/api/stream?ticket=${encodeURIComponent(ticket)}`
        }

        if (stopped) return
        es = new EventSource(streamUrl)

        es.onopen = () => {
          backoffMs = 2000
          setError(null)
          stopPolling()
        }

        es.addEventListener('order:upsert', (ev) => {
          try {
            const ord = JSON.parse(ev.data)
            if (isAdmin && archived && !ord.deletedAt) return
            if (!archived && ord.deletedAt) {
              removeFromCache(ord.kode)
              notifyOrderStream('order:upsert', ord)
              return
            }
            upsertCachedOrder(ord)
            notifyOrderStream('order:upsert', ord)
          } catch {
            // abaikan payload rusak
          }
        })

        es.addEventListener('message:new', (ev) => {
          try {
            const { kode, message } = JSON.parse(ev.data)
            if (kode && message) appendMessageToCache(kode, message)
          } catch {
            // abaikan
          }
        })

        es.addEventListener('order:archived', (ev) => {
          try {
            const { kode } = JSON.parse(ev.data)
            if (!archived && kode) removeFromCache(kode)
            if (isAdmin && archived) fetchOrders()
            notifyOrderStream('order:archived', { kode })
          } catch {
            // abaikan
          }
        })

        es.onerror = () => {
          if (es) {
            es.close()
            es = null
          }
          if (stopped) return
          setError('Koneksi terputus, mencoba lagi…')
          startPolling()
          reconnectTimer = setTimeout(() => {
            backoffMs = Math.min(30_000, backoffMs * 2)
            connectSSE()
          }, backoffMs)
        }
      } catch {
        if (!stopped) {
          startPolling()
          reconnectTimer = setTimeout(() => {
            backoffMs = Math.min(30_000, backoffMs * 2)
            connectSSE()
          }, backoffMs)
        }
      }
    }

    Promise.resolve()
      .then(() => fetchOrders())
      .then(() => {
        if (!stopped) connectSSE()
      })

    return () => {
      stopped = true
      storeListeners.delete(sync)
      if (es) es.close()
      if (reconnectTimer) clearTimeout(reconnectTimer)
      stopPolling()
    }
  }, [fetchOrders, isAdmin, archived])

  return { orders, loading, error, refresh: fetchOrders }
}

/** Kompatibilitas hook lama yang mengembalikan array langsung */
export function useOrdersList(opts = {}) {
  return useOrders(opts).orders
}

/** Pembaca sinkron untuk Chatbot (dari cache server terbaru + fallback localStorage lama) */
export function getOrders() {
  if (cachedOrders.length > 0) return cachedOrders
  try {
    return JSON.parse(localStorage.getItem(LEGACY_ORDERS_KEY) || '[]')
  } catch {
    return []
  }
}

/* ───────── Formatter ───────── */

export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

const BAYAR = { transfer: 'Transfer Bank', qris: 'QRIS', cod: 'Bayar di Tempat (COD)' }
export const bayarLabel = (b) => BAYAR[b] || b
export const statusClass = (s) => 'st st--' + s.split(' ').pop().toLowerCase()
