import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import compression from 'compression'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { STATUSES, STATUS_INFO, CANCELLED, calcTotals } from '../shared/pricing.js'
import {
  ADMIN_COOKIE_NAME,
  sha256,
  randomToken,
  verifyPassword,
  verifyAdminSession,
  verifyCustomerToken,
} from './auth.js'
import {
  normStatus,
  normalizeWA,
  makeUniqueOrderCode,
  getOrderWithChat,
  attachChatsToRows,
  ordersToCSV,
} from './orders.js'
import { createSseHub } from './sse.js'
import { getSalesStats, getSummaryStats } from './stats.js'

const ALL_STATUSES = [...STATUSES, CANCELLED]

/* ───────── Zod schemas ───────── */

const orderItemSchema = z.object({
  key: z.string().min(1).max(200),
  id: z.union([z.number(), z.string()]),
  name: z.string().min(1).max(120),
  cat: z.string().max(60).optional(),
  img: z.string().max(250).optional(),
  emoji: z.string().max(20).optional(),
  color: z.string().max(40).optional(),
  extra: z.boolean().optional(),
  isPackage: z.boolean().optional(),
  boxesCount: z.number().int().min(1).max(100).optional(),
  drinks: z.array(z.string().max(80)).max(20).optional(),
  iceLevel: z.string().max(40).nullable().optional(),
  sugarLevel: z.string().max(40).nullable().optional(),
  addons: z.array(z.union([z.string().max(40), z.number()])).max(20).optional(),
  note: z.string().max(300).optional(),
  unit: z.number().int().min(0).max(50_000_000),
  qty: z.number().int().min(1).max(5_000),
})

const createOrderSchema = z.object({
  nama: z.string().trim().min(1, 'Nama wajib diisi').max(100),
  wa: z.string().trim().min(8, 'Nomor WhatsApp tidak valid').max(25),
  label: z.string().trim().max(100).optional().default(''),
  tanggal: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid'),
  jam: z.string().trim().min(1).max(20),
  alamat: z.string().trim().min(1, 'Alamat wajib diisi').max(400),
  catatan: z.string().trim().max(400).optional().default(''),
  bayar: z.enum(['transfer', 'qris', 'cod']),
  items: z.array(orderItemSchema).min(1, 'Keranjang kosong').max(100),
  t: z
    .object({
      total: z.number().min(0),
      subtotal: z.number().min(0).optional(),
      diskon: z.number().min(0).optional(),
      ongkir: z.number().min(0).optional(),
      boxes: z.number().int().min(0).optional(),
      items: z.number().int().min(0).optional(),
    })
    .optional(),
})

const claimOrderSchema = z.object({
  kode: z.string().trim().min(3).max(40),
  wa: z.string().trim().min(6).max(25),
})

const messageSchema = z.object({
  text: z.string().trim().min(1, 'Pesan tidak boleh kosong').max(500, 'Pesan maksimal 500 karakter'),
})

const loginSchema = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(200),
  remember: z.boolean().optional().default(false),
})

const statusSchema = z.object({
  status: z.enum([STATUSES[0], STATUSES[1], STATUSES[2], CANCELLED]),
})

const streamTicketSchema = z.object({
  tokens: z
    .array(
      z.object({
        kode: z.string().min(1).max(40),
        token: z.string().min(1).max(200),
      })
    )
    .max(50),
})

const salesStatsQuerySchema = z
  .object({
    mode: z.enum(['week', 'month']).default('week'),
    metric: z.enum(['omzet', 'count']).default('omzet'),
    periods: z.coerce.number().int().min(1).max(26).optional(),
    includeArchived: z.enum(['0', '1']).optional().default('0'),
  })
  .superRefine((val, ctx) => {
    const max = val.mode === 'month' ? 24 : 26
    if (val.periods !== undefined && val.periods > max) {
      ctx.addIssue({
        code: 'custom',
        path: ['periods'],
        message: `Maksimal ${max} periode untuk mode ${val.mode}.`,
      })
    }
  })

/* ───────── Helpers ───────── */

function parseTokenPairs(headerVal) {
  if (!headerVal || typeof headerVal !== 'string') return []
  return headerVal
    .split(',')
    .slice(0, 50)
    .map((part) => {
      const idx = part.indexOf(':')
      if (idx <= 0) return null
      return {
        kode: part.slice(0, idx).trim().toUpperCase(),
        token: part.slice(idx + 1).trim(),
      }
    })
    .filter((p) => p && p.kode && p.token)
}

export function createApp(db, options = {}) {
  const app = express()
  const sse = createSseHub()

  const trustProxy = options.trustProxy ?? Number(process.env.TRUST_PROXY || 0)
  if (trustProxy) app.set('trust proxy', trustProxy)

  const isProd = (options.nodeEnv ?? process.env.NODE_ENV) === 'production'
  const cookieSecure =
    options.cookieSecure ??
    (process.env.COOKIE_SECURE === 'true' || (isProd && process.env.COOKIE_SECURE !== 'false'))

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
          'img-src': ["'self'", 'data:'],
        },
      },
    })
  )

  app.use(
    compression({
      filter: (req, res) => {
        if (req.path === '/api/stream') return false
        return compression.filter(req, res)
      },
    })
  )

  app.use(cookieParser())
  app.use(express.json({ limit: '100kb' }))

  // Matikan cache untuk semua endpoint /api
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })

  // Rate limiters
  const generalLimiter = rateLimit({
    windowMs: 60_000,
    limit: options.generalRateLimit ?? 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Terlalu banyak permintaan. Coba sebentar lagi.' },
  })
  app.use('/api', generalLimiter)

  const loginLimiter = rateLimit({
    windowMs: 60_000,
    limit: options.loginRateLimit ?? 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Terlalu banyak percobaan login. Tunggu 1 menit.' },
  })

  const claimLimiter = rateLimit({
    windowMs: 60_000,
    limit: options.claimRateLimit ?? 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Terlalu banyak percobaan pencarian. Tunggu 1 menit.' },
  })

  const createLimiter = rateLimit({
    windowMs: 60 * 60_000,
    limit: options.createRateLimit ?? 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Batas pembuatan pesanan per jam tercapai. Coba lagi nanti.' },
  })

  // Progressive delay map untuk login gagal
  const loginFailures = new Map()

  function requireAdmin(req, res, next) {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    const admin = verifyAdminSession(db, sid)
    if (!admin) return res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir.' })
    req.admin = admin
    next()
  }

  function requireCustomerOrder(req, res, next) {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const token = req.get('X-Order-Token')
    if (!token) return res.status(401).json({ error: 'Token pesanan diperlukan.' })
    if (!verifyCustomerToken(db, kode, token)) {
      return res.status(403).json({ error: 'Akses ke pesanan ini ditolak.' })
    }
    const order = db.prepare('SELECT * FROM orders WHERE kode = ? AND deleted_at IS NULL').get(kode)
    if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })
    req.orderRow = order
    next()
  }

  /* ───────── Health ───────── */

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get()
      res.json({ ok: true, time: new Date().toISOString() })
    } catch {
      res.status(500).json({ ok: false })
    }
  })

  /* ───────── Auth Admin ───────── */

  app.post('/api/admin/login', loginLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Username dan password wajib diisi.' })

    const ip = req.ip || 'unknown'
    const fails = loginFailures.get(ip) || 0
    if (fails > 0 && !options.disableLoginDelay) {
      await new Promise((r) => setTimeout(r, Math.min(2000, fails * 400)))
    }

    const username = parsed.data.username.toLowerCase()
    const admin = db.prepare('SELECT id, username, password_hash FROM admins WHERE username = ?').get(username)

    if (!admin || !verifyPassword(parsed.data.password, admin.password_hash)) {
      loginFailures.set(ip, fails + 1)
      return res.status(401).json({ error: 'Username atau password salah.' })
    }

    loginFailures.delete(ip)
    const rawSid = randomToken(32)
    const idHash = sha256(rawSid)
    const days = parsed.data.remember ? 30 : 7
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString()

    db.prepare(
      'INSERT INTO admin_sessions (id_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(idHash, admin.id, expiresAt, new Date().toISOString())

    res.cookie(ADMIN_COOKIE_NAME, rawSid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      expires: new Date(expiresAt),
      path: '/',
    })

    res.json({ admin: { username: admin.username } })
  })

  app.post('/api/admin/logout', (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    if (sid) {
      db.prepare('DELETE FROM admin_sessions WHERE id_hash = ?').run(sha256(sid))
    }
    res.clearCookie(ADMIN_COOKIE_NAME, { path: '/' })
    res.json({ ok: true })
  })

  app.get('/api/admin/me', (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    const admin = verifyAdminSession(db, sid)
    if (!admin) return res.status(401).json({ error: 'Belum login.' })
    res.json({ admin: { username: admin.username } })
  })

  /* ───────── Pelanggan: Orders ───────── */

  app.post('/api/orders', createLimiter, (req, res) => {
    const parsed = createOrderSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data pesanan tidak valid.' })
    }

    const data = parsed.data
    const waNorm = normalizeWA(data.wa)
    if (!/^628\d{7,12}$/.test(waNorm)) {
      return res.status(400).json({ error: 'Nomor WhatsApp tidak valid (contoh 0812xxxx).' })
    }

    const serverTotals = calcTotals(data.items)
    if (data.t && Math.abs(serverTotals.total - Number(data.t.total)) > 0) {
      return res.status(400).json({ error: 'Total harga tidak sesuai perhitungan server.' })
    }

    const now = new Date().toISOString()
    const kode = makeUniqueOrderCode(db)
    const rawToken = randomToken(32)
    const tokenHash = sha256(rawToken)
    const history = [{ status: STATUSES[0], at: now }]

    db.transaction(() => {
      db.prepare(`
        INSERT INTO orders (
          kode, nama, wa, wa_norm, label, tanggal, jam, alamat, catatan, bayar,
          items_json, totals_json, status, created_at, updated_at,
          unread_admin, unread_customer, history_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
      `).run(
        kode,
        data.nama,
        data.wa,
        waNorm,
        data.label || '',
        data.tanggal,
        data.jam,
        data.alamat,
        data.catatan || '',
        data.bayar,
        JSON.stringify(data.items),
        JSON.stringify(serverTotals),
        STATUSES[0],
        now,
        now,
        JSON.stringify(history)
      )

      db.prepare('INSERT INTO order_tokens (kode, token_hash, created_at) VALUES (?, ?, ?)').run(
        kode,
        tokenHash,
        now
      )

      const insertMsg = db.prepare(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)'
      )
      insertMsg.run(
        crypto.randomUUID(),
        kode,
        'system',
        `Pesanan ${kode} dibuat (${serverTotals.boxes} box · Rp${serverTotals.total.toLocaleString('id-ID')}).`,
        now
      )
      insertMsg.run(
        crypto.randomUUID(),
        kode,
        'admin',
        `Halo ${data.nama}! 👋 Terima kasih sudah memesan di Nyam Box. Pesanan Anda sudah kami terima dan sedang disiapkan dapur. Silakan tanya apa saja di sini ya.`,
        new Date(Date.now() + 1).toISOString()
      )
    })()

    const order = getOrderWithChat(db, kode)
    sse.broadcast('order:upsert', kode, order)
    res.status(201).json({ order, customerToken: rawToken })
  })

  app.post('/api/orders/claim', claimLimiter, (req, res) => {
    const parsed = claimOrderSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'Kode atau nomor WhatsApp tidak cocok.' })
    }

    const kode = parsed.data.kode.toUpperCase()
    const waNorm = normalizeWA(parsed.data.wa)

    const row = db.prepare('SELECT kode, wa_norm FROM orders WHERE kode = ? AND deleted_at IS NULL').get(kode)
    if (!row || row.wa_norm !== waNorm) {
      return res.status(404).json({ error: 'Kode atau nomor WhatsApp tidak cocok.' })
    }

    const rawToken = randomToken(32)
    db.prepare('INSERT INTO order_tokens (kode, token_hash, created_at) VALUES (?, ?, ?)').run(
      kode,
      sha256(rawToken),
      new Date().toISOString()
    )

    const order = getOrderWithChat(db, kode)
    res.json({ order, customerToken: rawToken })
  })

  app.post('/api/orders/stream-ticket', (req, res) => {
    const parsed = streamTicketSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Daftar token tidak valid.' })

    const validKodes = []
    for (const pair of parsed.data.tokens) {
      const kode = pair.kode.toUpperCase()
      if (verifyCustomerToken(db, kode, pair.token)) {
        validKodes.push(kode)
      }
    }

    const ticket = sse.createTicket(validKodes)
    res.json({ ticket })
  })

  app.get('/api/orders/mine', (req, res) => {
    const pairs = parseTokenPairs(req.get('X-Order-Tokens'))
    const validKodes = []
    for (const p of pairs) {
      if (verifyCustomerToken(db, p.kode, p.token)) {
        validKodes.push(p.kode)
      }
    }
    if (!validKodes.length) return res.json({ orders: [] })

    const placeholders = validKodes.map(() => '?').join(',')
    const rows = db
      .prepare(
        `SELECT * FROM orders WHERE kode IN (${placeholders}) AND deleted_at IS NULL ORDER BY created_at DESC`
      )
      .all(...validKodes)

    res.json({ orders: attachChatsToRows(db, rows) })
  })

  app.post('/api/orders/:kode/messages', requireCustomerOrder, (req, res) => {
    const parsed = messageSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' })
    }

    const kode = req.orderRow.kode
    const now = new Date().toISOString()
    const msgId = crypto.randomUUID()

    db.transaction(() => {
      db.prepare('INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)').run(
        msgId,
        kode,
        'customer',
        parsed.data.text,
        now
      )
      db.prepare(
        'UPDATE orders SET unread_admin = unread_admin + 1, updated_at = ? WHERE kode = ?'
      ).run(now, kode)
    })()

    const message = { id: msgId, from: 'customer', text: parsed.data.text, at: now }
    const order = getOrderWithChat(db, kode)
    sse.broadcast('message:new', kode, { kode, message })
    sse.broadcast('order:upsert', kode, order)
    res.status(201).json({ message, order })
  })

  app.post('/api/orders/:kode/read', requireCustomerOrder, (req, res) => {
    const kode = req.orderRow.kode
    if (req.orderRow.unread_customer > 0) {
      db.prepare('UPDATE orders SET unread_customer = 0 WHERE kode = ?').run(kode)
      sse.broadcast('order:upsert', kode, getOrderWithChat(db, kode))
    }
    res.json({ ok: true })
  })

  app.post('/api/orders/:kode/receive', requireCustomerOrder, (req, res) => {
    const row = req.orderRow
    if (row.status !== 'Diantar') {
      return res.status(400).json({ error: 'Pesanan hanya bisa ditandai selesai saat status Diantar.' })
    }

    const now = new Date().toISOString()
    const history = [...JSON.parse(row.history_json), { status: 'Selesai', at: now }]
    const msgId = crypto.randomUUID()
    const sysText = `Status pesanan: ${STATUS_INFO.Selesai.icon} Selesai`

    db.transaction(() => {
      db.prepare(
        'UPDATE orders SET status = ?, history_json = ?, unread_admin = unread_admin + 1, updated_at = ? WHERE kode = ?'
      ).run('Selesai', JSON.stringify(history), now, row.kode)
      db.prepare('INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)').run(
        msgId,
        row.kode,
        'system',
        sysText,
        now
      )
    })()

    const order = getOrderWithChat(db, row.kode)
    sse.broadcast('message:new', row.kode, {
      kode: row.kode,
      message: { id: msgId, from: 'system', text: sysText, at: now },
    })
    sse.broadcast('order:upsert', row.kode, order)
    res.json({ order })
  })

  /* ───────── Admin: Stats ───────── */

  app.get('/api/admin/stats/sales', requireAdmin, (req, res) => {
    const parsed = salesStatsQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Parameter statistik tidak valid.' })
    }
    const { mode, metric, periods, includeArchived } = parsed.data
    const stats = getSalesStats(db, {
      mode,
      metric,
      periods,
      includeArchived: includeArchived === '1',
    })
    res.json(stats)
  })

  app.get('/api/admin/stats/summary', requireAdmin, (_req, res) => {
    res.json(getSummaryStats(db))
  })

  /* ───────── Admin: Orders ───────── */

  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    const archived = req.query.archived === '1'
    const limit = Math.min(Math.max(Number(req.query.limit) || 300, 1), 500)
    const before = typeof req.query.before === 'string' && req.query.before ? req.query.before : null

    const where = [archived ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL']
    const params = []
    if (before) {
      where.push('created_at < ?')
      params.push(before)
    }

    const rows = db
      .prepare(`SELECT * FROM orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit)

    res.json({ orders: attachChatsToRows(db, rows) })
  })

  app.post('/api/admin/orders/:kode/status', requireAdmin, (req, res) => {
    const parsed = statusSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Status tidak valid.' })

    const kode = String(req.params.kode || '').trim().toUpperCase()
    const row = db.prepare('SELECT * FROM orders WHERE kode = ?').get(kode)
    if (!row) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const now = new Date().toISOString()
    const nextStatus = parsed.data.status
    const history = [...JSON.parse(row.history_json), { status: nextStatus, at: now }]
    const msgId = crypto.randomUUID()
    const sysText = `Status pesanan: ${STATUS_INFO[nextStatus]?.icon || '❌'} ${nextStatus}`

    db.transaction(() => {
      db.prepare(
        'UPDATE orders SET status = ?, history_json = ?, unread_customer = unread_customer + 1, updated_at = ? WHERE kode = ?'
      ).run(nextStatus, JSON.stringify(history), now, kode)
      db.prepare('INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)').run(
        msgId,
        kode,
        'system',
        sysText,
        now
      )
    })()

    const order = getOrderWithChat(db, kode)
    sse.broadcast('message:new', kode, {
      kode,
      message: { id: msgId, from: 'system', text: sysText, at: now },
    })
    sse.broadcast('order:upsert', kode, order)
    res.json({ order })
  })

  app.post('/api/admin/orders/:kode/messages', requireAdmin, (req, res) => {
    const parsed = messageSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' })
    }

    const kode = String(req.params.kode || '').trim().toUpperCase()
    const row = db.prepare('SELECT kode FROM orders WHERE kode = ?').get(kode)
    if (!row) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const now = new Date().toISOString()
    const msgId = crypto.randomUUID()

    db.transaction(() => {
      db.prepare('INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)').run(
        msgId,
        kode,
        'admin',
        parsed.data.text,
        now
      )
      db.prepare(
        'UPDATE orders SET unread_customer = unread_customer + 1, updated_at = ? WHERE kode = ?'
      ).run(now, kode)
    })()

    const message = { id: msgId, from: 'admin', text: parsed.data.text, at: now }
    const order = getOrderWithChat(db, kode)
    sse.broadcast('message:new', kode, { kode, message })
    sse.broadcast('order:upsert', kode, order)
    res.status(201).json({ message, order })
  })

  app.post('/api/admin/orders/:kode/read', requireAdmin, (req, res) => {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const row = db.prepare('SELECT unread_admin FROM orders WHERE kode = ?').get(kode)
    if (row && row.unread_admin > 0) {
      db.prepare('UPDATE orders SET unread_admin = 0 WHERE kode = ?').run(kode)
      sse.broadcast('order:upsert', kode, getOrderWithChat(db, kode))
    }
    res.json({ ok: true })
  })

  app.post('/api/admin/orders/:kode/archive', requireAdmin, (req, res) => {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const now = new Date().toISOString()
    const resUpd = db
      .prepare('UPDATE orders SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE kode = ?')
      .run(now, req.admin.username, now, kode)
    if (resUpd.changes === 0) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const order = getOrderWithChat(db, kode)
    sse.broadcast('order:archived', kode, { kode, deletedAt: now, order })
    res.json({ order })
  })

  app.post('/api/admin/orders/:kode/restore', requireAdmin, (req, res) => {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const now = new Date().toISOString()
    const resUpd = db
      .prepare('UPDATE orders SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE kode = ?')
      .run(now, kode)
    if (resUpd.changes === 0) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const order = getOrderWithChat(db, kode)
    sse.broadcast('order:upsert', kode, order)
    res.json({ order })
  })

  app.get('/api/admin/export', requireAdmin, (req, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'json'
    const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all()
    const orders = attachChatsToRows(db, rows)
    const stamp = new Date().toISOString().slice(0, 10)

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="nyambox-orders-${stamp}.csv"`)
      return res.send('\uFEFF' + ordersToCSV(orders))
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="nyambox-orders-${stamp}.json"`)
    res.send(JSON.stringify(orders, null, 2))
  })

  app.post('/api/admin/import', requireAdmin, (req, res) => {
    const arr = Array.isArray(req.body) ? req.body : req.body?.orders
    if (!Array.isArray(arr)) {
      return res.status(400).json({ error: 'Format import harus berupa array pesanan.' })
    }

    let uploaded = 0
    let skipped = 0
    let failed = 0

    const insertOrder = db.prepare(`
      INSERT INTO orders (
        kode, nama, wa, wa_norm, label, tanggal, jam, alamat, catatan, bayar,
        items_json, totals_json, status, created_at, updated_at,
        unread_admin, unread_customer, history_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(kode) DO NOTHING
    `)
    const insertMsg = db.prepare(
      'INSERT OR IGNORE INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)'
    )

    const runImport = db.transaction(() => {
      for (const o of arr) {
        try {
          if (!o || !o.kode || !o.nama || !o.wa || !Array.isArray(o.items)) {
            failed++
            continue
          }
          const kode = String(o.kode).trim().toUpperCase()
          const now = new Date().toISOString()
          const createdAt = o.createdAt || now
          const status = normStatus(o.status)
          const totals = o.t || calcTotals(o.items)
          const history = Array.isArray(o.history)
            ? o.history.map((h) => ({ ...h, status: normStatus(h.status) }))
            : [{ status, at: createdAt }]

          const info = insertOrder.run(
            kode,
            String(o.nama).slice(0, 100),
            String(o.wa).slice(0, 25),
            normalizeWA(o.wa),
            String(o.label || '').slice(0, 100),
            String(o.tanggal || createdAt.slice(0, 10)),
            String(o.jam || '11:30'),
            String(o.alamat || '-').slice(0, 400),
            String(o.catatan || '').slice(0, 400),
            ['transfer', 'qris', 'cod'].includes(o.bayar) ? o.bayar : 'transfer',
            JSON.stringify(o.items),
            JSON.stringify(totals),
            ALL_STATUSES.includes(status) ? status : STATUSES[0],
            createdAt,
            now,
            Number(o.unreadAdmin || 0),
            Number(o.unreadCustomer || 0),
            JSON.stringify(history)
          )

          if (info.changes === 0) {
            skipped++
            continue
          }

          if (Array.isArray(o.chat)) {
            for (const m of o.chat) {
              const role = ['admin', 'customer', 'system'].includes(m.from) ? m.from : 'system'
              insertMsg.run(
                String(m.id || crypto.randomUUID()),
                kode,
                role,
                String(m.text || '').slice(0, 500),
                m.at || createdAt
              )
            }
          }
          uploaded++
        } catch {
          failed++
        }
      }
    })

    runImport()
    if (uploaded > 0) {
      const latest = db.prepare('SELECT * FROM orders WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 10').all()
      for (const o of attachChatsToRows(db, latest)) {
        sse.broadcast('order:upsert', o.kode, o)
      }
    }
    res.json({ uploaded, skipped, failed })
  })

  /* ───────── Real-time SSE ───────── */

  app.get('/api/stream', (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    const admin = verifyAdminSession(db, sid)

    let kodes = []
    if (!admin) {
      const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : ''
      if (ticket) {
        const consumed = sse.consumeTicket(ticket)
        if (!consumed) return res.status(401).json({ error: 'Tiket stream tidak valid.' })
        kodes = consumed
      } else if (typeof req.query.tokens === 'string' && req.query.tokens) {
        const pairs = parseTokenPairs(req.query.tokens)
        kodes = pairs.filter((p) => verifyCustomerToken(db, p.kode, p.token)).map((p) => p.kode)
      }
      if (!kodes.length) return res.status(401).json({ error: 'Tidak terautentikasi untuk stream.' })
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    if (typeof res.flushHeaders === 'function') res.flushHeaders()

    res.write(': connected\n\n')
    sse.addClient(res, {
      isAdmin: Boolean(admin),
      kodes,
      lastEventId: req.get('Last-Event-ID'),
    })
  })

  /* ───────── Production static files ───────── */

  const distDir = options.distDir || path.resolve(process.cwd(), 'dist')
  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get(/^\/admin\/?$/, (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'))
    })
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  app.locals.sse = sse
  return app
}
