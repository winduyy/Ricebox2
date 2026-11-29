import crypto from 'node:crypto'
import { STATUSES, CANCELLED } from '../shared/pricing.js'

const LEGACY_STATUS = {
  'Menunggu Konfirmasi': 'Pesanan Dibuat',
  'Dikonfirmasi': 'Pesanan Dibuat',
  'Diproses': 'Pesanan Dibuat',
  'Dikirim': 'Diantar',
}

export function normStatus(s) {
  const mapped = LEGACY_STATUS[s] || s
  return [...STATUSES, CANCELLED].includes(mapped) ? mapped : STATUSES[0]
}

export function normalizeWA(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.startsWith('0')) return '62' + digits.slice(1)
  if (digits.startsWith('62')) return digits
  return digits
}

export function makeUniqueOrderCode(db) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const pick = () => chars[crypto.randomInt(0, chars.length)]
  const checkStmt = db.prepare('SELECT 1 FROM orders WHERE kode = ?')
  for (let i = 0; i < 10; i++) {
    const num = String(Date.now()).slice(-6)
    const kode = `RBX-${num}-${pick()}${pick()}`
    if (!checkStmt.get(kode)) return kode
  }
  // Fallback dengan angka acak jika terjadi tabrakan berulang dalam 1ms
  const rand6 = String(crypto.randomInt(100000, 999999))
  return `RBX-${rand6}-${pick()}${pick()}`
}

export function formatOrderRow(row, chat = []) {
  return {
    kode: row.kode,
    nama: row.nama,
    wa: row.wa,
    label: row.label || '',
    tanggal: row.tanggal,
    jam: row.jam,
    alamat: row.alamat,
    catatan: row.catatan || '',
    bayar: row.bayar,
    items: JSON.parse(row.items_json),
    t: JSON.parse(row.totals_json),
    status: row.status,
    stage: row.stage || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || null,
    deletedBy: row.deleted_by || null,
    unreadAdmin: row.unread_admin || 0,
    unreadCustomer: row.unread_customer || 0,
    history: JSON.parse(row.history_json),
    extra: row.extra_json ? JSON.parse(row.extra_json) : null,
    chat,
  }
}

export function getOrderWithChat(db, kode) {
  const row = db.prepare('SELECT * FROM orders WHERE kode = ?').get(kode)
  if (!row) return null
  const msgs = db
    .prepare('SELECT id, from_role AS "from", text, at FROM messages WHERE kode = ? ORDER BY at ASC')
    .all(kode)
  return formatOrderRow(row, msgs)
}

export function attachChatsToRows(db, rows) {
  if (!rows.length) return []
  const kodes = rows.map((r) => r.kode)
  const placeholders = kodes.map(() => '?').join(',')
  const allMsgs = db
    .prepare(
      `SELECT id, kode, from_role AS "from", text, at FROM messages WHERE kode IN (${placeholders}) ORDER BY at ASC`
    )
    .all(...kodes)

  const byKode = new Map()
  for (const m of allMsgs) {
    if (!byKode.has(m.kode)) byKode.set(m.kode, [])
    byKode.get(m.kode).push({ id: m.id, from: m.from, text: m.text, at: m.at })
  }

  return rows.map((r) => formatOrderRow(r, byKode.get(r.kode) || []))
}

export function ordersToCSV(orders) {
  const esc = (v) => {
    const s = String(v ?? '').replace(/"/g, '""')
    return /[",\n\r]/.test(s) ? `"${s}"` : s
  }
  const header = ['Kode', 'Tanggal Dibuat', 'Nama', 'WhatsApp', 'Jadwal Antar', 'Status', 'Total Box', 'Total (Rp)', 'Pembayaran', 'Diarsipkan']
  const lines = [header.join(',')]
  for (const o of orders) {
    lines.push(
      [
        o.kode,
        o.createdAt,
        o.nama,
        o.wa,
        `${o.tanggal} ${o.jam}`,
        o.status,
        o.t?.boxes ?? 0,
        o.t?.total ?? 0,
        o.bayar,
        o.deletedAt || '',
      ]
        .map(esc)
        .join(',')
    )
  }
  return lines.join('\r\n')
}
