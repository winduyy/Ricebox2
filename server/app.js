import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import compression from 'compression'
import cookieParser from 'cookie-parser'
import { z } from 'zod'
import { STATUSES, STATUS_INFO, CANCELLED, calcTotals } from '../shared/pricing.js'
import {
  ADMIN_COOKIE_NAME,
  sha256,
  randomToken,
  verifyPassword,
  createAdminSessionToken,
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
import { createDbRateLimiter } from './rateLimit.js'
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

async function logAudit(db, actor, action, target = '', detail = null) {
  try {
    await db.run(
      'INSERT INTO audit_log (actor, action, target, detail_json, created_at) VALUES (?, ?, ?, ?, ?)',
      actor,
      action,
      target,
      detail ? JSON.stringify(detail) : null,
      new Date().toISOString()
    )
  } catch {
    // jangan gagalkan request utama hanya karena audit log
  }
}

export function createApp(db, options = {}) {
  const app = express()

  const defaultTrustProxy = process.env.VERCEL ? 1 : 0
  const trustProxy = options.trustProxy ?? Number(process.env.TRUST_PROXY || defaultTrustProxy)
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

  app.use(compression())
  app.use(cookieParser())
  app.use(express.json({ limit: '100kb' }))

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })

  // Rate limiters berbasis database (aman lintas instance serverless)
  const loginLimiter = createDbRateLimiter(db, {
    prefix: 'login',
    windowMs: 60_000,
    limit: options.loginRateLimit ?? 5,
    message: 'Terlalu banyak percobaan login. Tunggu 1 menit.',
  })

  const claimLimiter = createDbRateLimiter(db, {
    prefix: 'claim',
    windowMs: 60_000,
    limit: options.claimRateLimit ?? 5,
    message: 'Terlalu banyak percobaan pencarian. Tunggu 1 menit.',
  })

  const createLimiter = createDbRateLimiter(db, {
    prefix: 'create',
    windowMs: 60 * 60_000,
    limit: options.createRateLimit ?? 10,
    message: 'Batas pembuatan pesanan per jam tercapai. Coba lagi nanti.',
  })

  const loginFailures = new Map()

  async function requireAdmin(req, res, next) {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    const admin = await verifyAdminSession(db, sid)
    if (!admin) return res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir.' })
    req.admin = admin
    next()
  }

  async function requireCustomerOrder(req, res, next) {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const token = req.get('X-Order-Token')
    if (!token) return res.status(401).json({ error: 'Token pesanan diperlukan.' })
    if (!(await verifyCustomerToken(db, kode, token))) {
      return res.status(403).json({ error: 'Akses ke pesanan ini ditolak.' })
    }
    const order = await db.get('SELECT * FROM orders WHERE kode = ? AND deleted_at IS NULL', kode)
    if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })
    req.orderRow = order
    next()
  }

  /* ───────── Health & Cron ───────── */

  app.get('/api/health', async (_req, res) => {
    try {
      await db.get('SELECT 1 AS ok')
      res.json({
        ok: true,
        time: new Date().toISOString(),
        storage: db.isEphemeral ? 'ephemeral' : db.dialect === 'postgres' ? 'supabase' : 'persistent',
        dialect: db.dialect || 'sqlite',
      })
    } catch {
      res.status(500).json({ ok: false })
    }
  })

  app.get('/api/cron/backup', async (req, res) => {
    const secret = process.env.CRON_SECRET
    if (!secret) {
      return res.status(503).json({ error: 'CRON_SECRET belum dikonfigurasi.' })
    }
    const authHeader = req.get('Authorization') || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    const bufA = Buffer.from(token)
    const bufB = Buffer.from(secret)
    if (bufA.length !== bufB.length || bufA.length === 0 || !crypto.timingSafeEqual(bufA, bufB)) {
      return res.status(401).json({ error: 'Unauthorized.' })
    }

    const summary = await getSummaryStats(db)
    const now = new Date().toISOString()
    await logAudit(db, 'cron', 'backup_check', 'orders', {
      totalOrders: summary.totalOrders,
      totalOmzet: summary.totalOmzet,
    })
    res.json({ ok: true, timestamp: now, totalOrders: summary.totalOrders })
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
    const admin = await db.get('SELECT id, username, password_hash FROM admins WHERE username = ?', username)

    if (!admin) {
      const countRow = await db.get('SELECT COUNT(*) AS c FROM admins')
      if (Number(countRow?.c || 0) === 0) {
        return res.status(503).json({
          error: 'Akun admin belum dibuat di database. Setel ADMIN_USER dan ADMIN_PASSWORD (min. 10 karakter) di Environment Variables lalu Redeploy.',
        })
      }
      loginFailures.set(ip, fails + 1)
      return res.status(401).json({ error: 'Username atau password salah.' })
    }

    if (!verifyPassword(parsed.data.password, admin.password_hash)) {
      loginFailures.set(ip, fails + 1)
      return res.status(401).json({ error: 'Username atau password salah.' })
    }

    loginFailures.delete(ip)
    const days = parsed.data.remember ? 30 : 7
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString()
    const rawSid = createAdminSessionToken(db, admin.username, expiresAt)
    const idHash = sha256(rawSid)

    await db.run(
      'INSERT INTO admin_sessions (id_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      idHash,
      admin.id,
      expiresAt,
      new Date().toISOString()
    )
    await logAudit(db, admin.username, 'login', 'admin_sessions')

    res.cookie(ADMIN_COOKIE_NAME, rawSid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      expires: new Date(expiresAt),
      path: '/',
    })

    res.json({ admin: { username: admin.username } })
  })

  app.post('/api/admin/logout', async (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    if (sid) {
      await db.run('DELETE FROM admin_sessions WHERE id_hash = ?', sha256(sid))
    }
    res.clearCookie(ADMIN_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      path: '/',
    })
    res.json({ ok: true })
  })

  app.get('/api/admin/me', async (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    const admin = await verifyAdminSession(db, sid)
    if (!admin) return res.status(401).json({ error: 'Belum login.' })
    res.json({ admin: { username: admin.username } })
  })

  /* ───────── Pelanggan: Orders ───────── */

  app.post('/api/orders', createLimiter, async (req, res) => {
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
    const kode = await makeUniqueOrderCode(db)
    const rawToken = randomToken(32)
    const tokenHash = sha256(rawToken)
    const history = [{ status: STATUSES[0], at: now }]

    await db.transaction(async (tx) => {
      await tx.run(
        `
        INSERT INTO orders (
          kode, nama, wa, wa_norm, label, tanggal, jam, alamat, catatan, bayar,
          items_json, totals_json, status, created_at, updated_at,
          unread_admin, unread_customer, history_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
      `,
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

      await tx.run(
        'INSERT INTO order_tokens (kode, token_hash, created_at) VALUES (?, ?, ?)',
        kode,
        tokenHash,
        now
      )

      await tx.run(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        kode,
        'system',
        `Pesanan ${kode} dibuat (${serverTotals.boxes} box · Rp${serverTotals.total.toLocaleString('id-ID')}).`,
        now
      )
      await tx.run(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        kode,
        'admin',
        `Halo ${data.nama}! 👋 Terima kasih sudah memesan di Nyam Box. Pesanan Anda sudah kami terima dan sedang disiapkan dapur. Silakan tanya apa saja di sini ya.`,
        new Date(Date.now() + 1).toISOString()
      )
    })

    const order = await getOrderWithChat(db, kode)
    res.status(201).json({ order, customerToken: rawToken })
  })

  app.post('/api/orders/claim', claimLimiter, async (req, res) => {
    const parsed = claimOrderSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'Kode atau nomor WhatsApp tidak cocok.' })
    }

    const kode = parsed.data.kode.toUpperCase()
    const waNorm = normalizeWA(parsed.data.wa)

    const row = await db.get('SELECT kode, wa_norm FROM orders WHERE kode = ? AND deleted_at IS NULL', kode)
    if (!row || row.wa_norm !== waNorm) {
      return res.status(404).json({ error: 'Kode atau nomor WhatsApp tidak cocok.' })
    }

    const rawToken = randomToken(32)
    await db.run(
      'INSERT INTO order_tokens (kode, token_hash, created_at) VALUES (?, ?, ?)',
      kode,
      sha256(rawToken),
      new Date().toISOString()
    )

    const order = await getOrderWithChat(db, kode)
    res.json({ order, customerToken: rawToken })
  })

  app.get('/api/orders/mine', async (req, res) => {
    const pairs = parseTokenPairs(req.get('X-Order-Tokens'))
    const validKodes = []
    for (const p of pairs) {
      if (await verifyCustomerToken(db, p.kode, p.token)) {
        validKodes.push(p.kode)
      }
    }
    if (!validKodes.length) return res.json({ orders: [], cursor: new Date().toISOString() })

    const placeholders = validKodes.map(() => '?').join(',')
    const rows = await db.all(
      `SELECT * FROM orders WHERE kode IN (${placeholders}) AND deleted_at IS NULL ORDER BY created_at DESC`,
      ...validKodes
    )

    const orders = await attachChatsToRows(db, rows)
    const maxUpdated = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '')
    res.json({ orders, cursor: maxUpdated || new Date().toISOString() })
  })

  app.post('/api/orders/:kode/messages', requireCustomerOrder, async (req, res) => {
    const parsed = messageSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' })
    }

    const kode = req.orderRow.kode
    const now = new Date().toISOString()
    const msgId = crypto.randomUUID()

    await db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)',
        msgId,
        kode,
        'customer',
        parsed.data.text,
        now
      )
      await tx.run(
        'UPDATE orders SET unread_admin = unread_admin + 1, updated_at = ? WHERE kode = ?',
        now,
        kode
      )
    })

    const message = { id: msgId, from: 'customer', text: parsed.data.text, at: now }
    const order = await getOrderWithChat(db, kode)
    res.status(201).json({ message, order })
  })

  app.post('/api/orders/:kode/read', requireCustomerOrder, async (req, res) => {
    const kode = req.orderRow.kode
    if (req.orderRow.unread_customer > 0) {
      await db.run(
        'UPDATE orders SET unread_customer = 0, updated_at = ? WHERE kode = ?',
        new Date().toISOString(),
        kode
      )
    }
    res.json({ ok: true })
  })

  app.post('/api/orders/:kode/receive', requireCustomerOrder, async (req, res) => {
    const row = req.orderRow
    if (row.status !== 'Diantar') {
      return res.status(400).json({ error: 'Pesanan hanya bisa ditandai selesai saat status Diantar.' })
    }

    const now = new Date().toISOString()
    const history = [...JSON.parse(row.history_json), { status: 'Selesai', at: now }]
    const msgId = crypto.randomUUID()
    const sysText = `Status pesanan: ${STATUS_INFO.Selesai.icon} Selesai`

    await db.transaction(async (tx) => {
      await tx.run(
        'UPDATE orders SET status = ?, history_json = ?, unread_admin = unread_admin + 1, updated_at = ? WHERE kode = ?',
        'Selesai',
        JSON.stringify(history),
        now,
        row.kode
      )
      await tx.run(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)',
        msgId,
        row.kode,
        'system',
        sysText,
        now
      )
    })

    const order = await getOrderWithChat(db, row.kode)
    res.json({ order })
  })

  /* ───────── Polling Real-time: /api/changes ───────── */

  app.get('/api/changes', async (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE_NAME]
    const admin = await verifyAdminSession(db, sid)

    const since = typeof req.query.since === 'string' && req.query.since ? req.query.since : null
    const nowIso = new Date().toISOString()

    if (admin) {
      if (!since) {
        return res.json({ cursor: nowIso, serverTime: nowIso, orders: [] })
      }
      const rows = await db.all(
        'SELECT * FROM orders WHERE updated_at > ? ORDER BY updated_at ASC LIMIT 100',
        since
      )
      const orders = await attachChatsToRows(db, rows)
      const nextCursor = rows.length ? rows[rows.length - 1].updated_at : since
      return res.json({ cursor: nextCursor, serverTime: nowIso, orders })
    }

    const pairs = parseTokenPairs(req.get('X-Order-Tokens'))
    const validKodes = []
    for (const p of pairs) {
      if (await verifyCustomerToken(db, p.kode, p.token)) {
        validKodes.push(p.kode)
      }
    }
    if (!validKodes.length) {
      return res.status(401).json({ error: 'Tidak terautentikasi.' })
    }

    if (!since) {
      return res.json({ cursor: nowIso, serverTime: nowIso, orders: [] })
    }

    const placeholders = validKodes.map(() => '?').join(',')
    const rows = await db.all(
      `SELECT * FROM orders WHERE kode IN (${placeholders}) AND deleted_at IS NULL AND updated_at > ? ORDER BY updated_at ASC LIMIT 100`,
      ...validKodes,
      since
    )
    const orders = await attachChatsToRows(db, rows)
    const nextCursor = rows.length ? rows[rows.length - 1].updated_at : since
    res.json({ cursor: nextCursor, serverTime: nowIso, orders })
  })

  /* ───────── Admin: Stats ───────── */

  app.get('/api/admin/stats/sales', requireAdmin, async (req, res) => {
    const parsed = salesStatsQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Parameter statistik tidak valid.' })
    }
    const { mode, metric, periods, includeArchived } = parsed.data
    const stats = await getSalesStats(db, {
      mode,
      metric,
      periods,
      includeArchived: includeArchived === '1',
    })
    res.json(stats)
  })

  app.get('/api/admin/stats/summary', requireAdmin, async (_req, res) => {
    res.json(await getSummaryStats(db))
  })

  /* ───────── Admin: Orders ───────── */

  app.get('/api/admin/orders', requireAdmin, async (req, res) => {
    const archived = req.query.archived === '1'
    const limit = Math.min(Math.max(Number(req.query.limit) || 300, 1), 500)
    const before = typeof req.query.before === 'string' && req.query.before ? req.query.before : null

    const where = [archived ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL']
    const params = []
    if (before) {
      where.push('created_at < ?')
      params.push(before)
    }

    const rows = await db.all(
      `SELECT * FROM orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...params,
      limit
    )

    const maxUpdated = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '')
    res.json({ orders: await attachChatsToRows(db, rows), cursor: maxUpdated || new Date().toISOString() })
  })

  app.post('/api/admin/orders/:kode/status', requireAdmin, async (req, res) => {
    const parsed = statusSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Status tidak valid.' })

    const kode = String(req.params.kode || '').trim().toUpperCase()
    const row = await db.get('SELECT * FROM orders WHERE kode = ?', kode)
    if (!row) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const now = new Date().toISOString()
    const nextStatus = parsed.data.status
    const history = [...JSON.parse(row.history_json), { status: nextStatus, at: now }]
    const msgId = crypto.randomUUID()
    const sysText = `Status pesanan: ${STATUS_INFO[nextStatus]?.icon || '❌'} ${nextStatus}`

    await db.transaction(async (tx) => {
      await tx.run(
        'UPDATE orders SET status = ?, history_json = ?, unread_customer = unread_customer + 1, updated_at = ? WHERE kode = ?',
        nextStatus,
        JSON.stringify(history),
        now,
        kode
      )
      await tx.run(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)',
        msgId,
        kode,
        'system',
        sysText,
        now
      )
    })

    await logAudit(db, req.admin.username, 'status_change', kode, { status: nextStatus })
    const order = await getOrderWithChat(db, kode)
    res.json({ order })
  })

  app.post('/api/admin/orders/:kode/messages', requireAdmin, async (req, res) => {
    const parsed = messageSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' })
    }

    const kode = String(req.params.kode || '').trim().toUpperCase()
    const row = await db.get('SELECT kode FROM orders WHERE kode = ?', kode)
    if (!row) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const now = new Date().toISOString()
    const msgId = crypto.randomUUID()

    await db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?)',
        msgId,
        kode,
        'admin',
        parsed.data.text,
        now
      )
      await tx.run(
        'UPDATE orders SET unread_customer = unread_customer + 1, updated_at = ? WHERE kode = ?',
        now,
        kode
      )
    })

    const message = { id: msgId, from: 'admin', text: parsed.data.text, at: now }
    const order = await getOrderWithChat(db, kode)
    res.status(201).json({ message, order })
  })

  app.post('/api/admin/orders/:kode/read', requireAdmin, async (req, res) => {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const row = await db.get('SELECT unread_admin FROM orders WHERE kode = ?', kode)
    if (row && Number(row.unread_admin) > 0) {
      await db.run(
        'UPDATE orders SET unread_admin = 0, updated_at = ? WHERE kode = ?',
        new Date().toISOString(),
        kode
      )
    }
    res.json({ ok: true })
  })

  app.post('/api/admin/orders/:kode/archive', requireAdmin, async (req, res) => {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const now = new Date().toISOString()
    const resUpd = await db.run(
      'UPDATE orders SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE kode = ?',
      now,
      req.admin.username,
      now,
      kode
    )
    if (resUpd.changes === 0) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    await logAudit(db, req.admin.username, 'archive_order', kode)
    const order = await getOrderWithChat(db, kode)
    res.json({ order })
  })

  app.post('/api/admin/orders/:kode/restore', requireAdmin, async (req, res) => {
    const kode = String(req.params.kode || '').trim().toUpperCase()
    const now = new Date().toISOString()
    const resUpd = await db.run(
      'UPDATE orders SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE kode = ?',
      now,
      kode
    )
    if (resUpd.changes === 0) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    await logAudit(db, req.admin.username, 'restore_order', kode)
    const order = await getOrderWithChat(db, kode)
    res.json({ order })
  })

  app.get('/api/admin/export', requireAdmin, async (req, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'json'
    const rows = await db.all('SELECT * FROM orders ORDER BY created_at DESC')
    const orders = await attachChatsToRows(db, rows)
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

  app.post('/api/admin/import', requireAdmin, async (req, res) => {
    const arr = Array.isArray(req.body) ? req.body : req.body?.orders
    if (!Array.isArray(arr)) {
      return res.status(400).json({ error: 'Format import harus berupa array pesanan.' })
    }

    let uploaded = 0
    let skipped = 0
    let failed = 0

    await db.transaction(async (tx) => {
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

          const info = await tx.run(
            `
            INSERT INTO orders (
              kode, nama, wa, wa_norm, label, tanggal, jam, alamat, catatan, bayar,
              items_json, totals_json, status, created_at, updated_at,
              unread_admin, unread_customer, history_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(kode) DO NOTHING
          `,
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
              await tx.run(
                'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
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

    await logAudit(db, req.admin.username, 'import_orders', 'orders', { uploaded, skipped, failed })
    res.json({ uploaded, skipped, failed })
  })

  // Pastikan path /api/* yang tidak dikenal selalu mengembalikan 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' })
  })

  /* ───────── Standalone production static files (non-Vercel) ───────── */

  const distDir = options.distDir || path.resolve(process.cwd(), 'dist')
  if (isProd && !process.env.VERCEL && fs.existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get(/^\/admin\/?$/, (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'))
    })
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  // Error handler JSON agar error async tidak menghasilkan halaman HTML
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    console.error('[api-error]', err)
    if (req.path.startsWith('/api')) {
      return res.status(500).json({ error: 'Terjadi kesalahan pada server.' })
    }
    res.status(500).send('Terjadi kesalahan pada server.')
  })

  return app
}
