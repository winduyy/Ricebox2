import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { buildPgPoolConfig, convertSqlitePlaceholdersToPg, createDatabaseClient, ensureSchema, openDatabase } from './db.js'
import { createAdmin, seedInitialAdmin } from './auth.js'
import { createApp } from './app.js'
import { getSalesStats, getSummaryStats } from './stats.js'

const SAMPLE_ITEMS = [
  { key: '1--', id: 1, name: 'Ricebox Ayam Katsu', unit: 25000, qty: 2, boxesCount: 1, extra: false },
]

function validOrderPayload(overrides = {}) {
  return {
    nama: 'Budi Santoso',
    wa: '081234567890',
    label: 'Divisi IT',
    tanggal: '2026-12-01',
    jam: '11:30',
    alamat: 'Jl. Merdeka No. 10',
    catatan: 'Sambal pisah',
    bayar: 'transfer',
    items: SAMPLE_ITEMS,
    t: { boxes: 2, items: 2, subtotal: 50000, diskon: 0, ongkir: 3000, total: 53000 },
    ...overrides,
  }
}

describe('Nyam Box Backend API', () => {
  let db
  let server
  let baseUrl
  let adminCookie

  before(async () => {
    db = await openDatabase(':memory:')
    await createAdmin(db, 'superadmin', 'RahasiaKuat123!')
    const app = createApp(db, {
      nodeEnv: 'test',
      cookieSecure: true,
      disableLoginDelay: true,
      createRateLimit: 100,
      loginRateLimit: 5,
      claimRateLimit: 5,
    })

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        baseUrl = `http://127.0.0.1:${addr.port}`
        resolve()
      })
    })
  })

  after(async () => {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  })

  it('GET /api/health returns ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.ok, true)
  })

  it('menolak pembuatan pesanan jika total dimanipulasi', async () => {
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        validOrderPayload({
          t: { boxes: 2, items: 2, subtotal: 50000, diskon: 0, ongkir: 0, total: 1000 },
        })
      ),
    })
    assert.equal(res.status, 400)
  })

  it('membuat pesanan dan menghitung ulang total di server (termasuk diskon >= 5 box)', async () => {
    const items5 = [
      { key: '1--', id: 1, name: 'Ricebox Ayam Katsu', unit: 25000, qty: 5, boxesCount: 1, extra: false },
    ]
    // subtotal = 125000, diskon 10% = 12500, ongkir = 3000 -> total = 115500
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        validOrderPayload({
          items: items5,
          t: { boxes: 5, items: 5, subtotal: 125000, diskon: 12500, ongkir: 3000, total: 115500 },
        })
      ),
    })
    assert.equal(res.status, 201)
    const body = await res.json()
    assert.match(body.order.kode, /^RBX-\d{6}-[A-Z]{2}$/)
    assert.equal(body.order.t.diskon, 12500)
    assert.equal(body.order.t.total, 115500)
    assert.ok(body.customerToken)
  })

  it('pelanggan tidak dapat membaca atau mengirim pesan ke pesanan orang lain', async () => {
    const resA = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validOrderPayload({ nama: 'Pelanggan A', wa: '081111111111' })),
    })
    const { order: orderA } = await resA.json()

    const resB = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validOrderPayload({ nama: 'Pelanggan B', wa: '082222222222' })),
    })
    const { customerToken: tokenB } = await resB.json()

    // B mencoba kirim pesan ke order A
    const msgRes = await fetch(`${baseUrl}/api/orders/${orderA.kode}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Order-Token': tokenB },
      body: JSON.stringify({ text: 'Halo curang' }),
    })
    assert.equal(msgRes.status, 403)

    // B mencoba baca order A lewat /mine dengan token palsu
    const mineRes = await fetch(`${baseUrl}/api/orders/mine`, {
      headers: { 'X-Order-Tokens': `${orderA.kode}:${tokenB}` },
    })
    const mineBody = await mineRes.json()
    assert.equal(mineBody.orders.length, 0)
  })

  it('claim dengan WA salah ditolak dengan pesan generik, WA benar berhasil', async () => {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validOrderPayload({ wa: '+6281299887766' })),
    })
    const { order } = await createRes.json()

    const badClaim = await fetch(`${baseUrl}/api/orders/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kode: order.kode, wa: '081200000000' }),
    })
    assert.equal(badClaim.status, 404)
    const badBody = await badClaim.json()
    assert.equal(badBody.error, 'Kode atau nomor WhatsApp tidak cocok.')

    const goodClaim = await fetch(`${baseUrl}/api/orders/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kode: order.kode, wa: '081299887766' }),
    })
    assert.equal(goodClaim.status, 200)
    const goodBody = await goodClaim.json()
    assert.equal(goodBody.order.kode, order.kode)
    assert.ok(goodBody.customerToken)
  })

  it('non-admin ditolak mengakses /api/admin/* dan login salah dibatasi rate limit', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/orders`)
    assert.equal(unauth.status, 401)

    // 5 percobaan gagal menggunakan header X-Forwarded-For berbeda? Tidak, langsung dari IP test
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'superadmin', password: 'salahpassword' }),
      })
      assert.equal(r.status, 401)
    }

    const limited = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'superadmin', password: 'RahasiaKuat123!' }),
    })
    assert.equal(limited.status, 429)
  })

  it('arsip & pulihkan tidak menghapus data permanen, serta import tidak membuat duplikat', async () => {
    // Login admin dengan membuat sesi langsung di DB atau lewat endpoint bila belum kena limit
    // Karena test sebelumnya menghabiskan rate limit IP 127.0.0.1 untuk login, kita buat app baru?
    // Tidak, kita bisa reset dengan sub-test atau pakai DB langsung untuk sesi di test ini,
    // lalu verifikasi cookie bekerja lewat endpoint admin!
    const { randomToken, sha256, ADMIN_COOKIE_NAME } = await import('./auth.js')
    const sid = randomToken(32)
    const adminRow = await db.get('SELECT id FROM admins WHERE username = ?', 'superadmin')
    await db.run(
      'INSERT INTO admin_sessions (id_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      sha256(sid),
      adminRow.id,
      new Date(Date.now() + 86_400_000).toISOString(),
      new Date().toISOString()
    )
    adminCookie = `${ADMIN_COOKIE_NAME}=${sid}`

    // Import 2 order (1 baru, 1 duplikat)
    const importPayload = [
      {
        kode: 'RBX-999111',
        nama: 'Lama Satu',
        wa: '081344556677',
        tanggal: '2026-11-20',
        jam: '12:00',
        alamat: 'Jl. Lama 1',
        bayar: 'cod',
        items: SAMPLE_ITEMS,
        t: { boxes: 2, items: 2, subtotal: 50000, diskon: 0, ongkir: 3000, total: 53000 },
        status: 'Pesanan Dibuat',
        chat: [{ id: 'm1', from: 'customer', text: 'Pesan lama', at: '2026-11-20T05:00:00.000Z' }],
      },
    ]

    const imp1 = await fetch(`${baseUrl}/api/admin/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify(importPayload),
    })
    assert.equal(imp1.status, 200)
    const imp1Body = await imp1.json()
    assert.equal(imp1Body.uploaded, 1)
    assert.equal(imp1Body.skipped, 0)

    const imp2 = await fetch(`${baseUrl}/api/admin/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify(importPayload),
    })
    const imp2Body = await imp2.json()
    assert.equal(imp2Body.uploaded, 0)
    assert.equal(imp2Body.skipped, 1)

    // Arsipkan
    const archRes = await fetch(`${baseUrl}/api/admin/orders/RBX-999111/archive`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    })
    assert.equal(archRes.status, 200)

    const archivedList = await (
      await fetch(`${baseUrl}/api/admin/orders?archived=1`, { headers: { Cookie: adminCookie } })
    ).json()
    assert.ok(archivedList.orders.some((o) => o.kode === 'RBX-999111'))

    // Pulihkan
    const restRes = await fetch(`${baseUrl}/api/admin/orders/RBX-999111/restore`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    })
    assert.equal(restRes.status, 200)

    const activeList = await (
      await fetch(`${baseUrl}/api/admin/orders?archived=0`, { headers: { Cookie: adminCookie } })
    ).json()
    assert.ok(activeList.orders.some((o) => o.kode === 'RBX-999111'))
  })

  it('GET /api/changes mengembalikan pesanan baru, /api/tidak-ada mengembalikan 404 JSON, dan rate limit bertahan lintas instance', async () => {
    const cursorRes = await fetch(`${baseUrl}/api/changes`, {
      headers: { Cookie: adminCookie },
    })
    assert.equal(cursorRes.status, 200)
    const { cursor } = await cursorRes.json()
    assert.ok(cursor)

    // Buat pesanan baru setelah cursor
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validOrderPayload({ nama: 'Polling Tester' })),
    })
    assert.equal(createRes.status, 201)

    const changesRes = await fetch(`${baseUrl}/api/changes?since=${encodeURIComponent(cursor)}`, {
      headers: { Cookie: adminCookie },
    })
    assert.equal(changesRes.status, 200)
    const changesBody = await changesRes.json()
    assert.ok(changesBody.orders.some((o) => o.nama === 'Polling Tester'))

    // Path API tidak ada -> 404 JSON
    const notFoundRes = await fetch(`${baseUrl}/api/tidak-ada`)
    assert.equal(notFoundRes.status, 404)
    assert.match(notFoundRes.headers.get('content-type') || '', /application\/json/)
    const notFoundBody = await notFoundRes.json()
    assert.ok(notFoundBody.error)

    // Simulasikan instance Express baru (cold start baru) dengan DB yang sama:
    // rate limit login IP 127.0.0.1 dari tes sebelumnya masih tercatat di tabel rate_limits
    const app2 = createApp(db, {
      nodeEnv: 'test',
      cookieSecure: true,
      disableLoginDelay: true,
      loginRateLimit: 5,
    })
    const server2 = await new Promise((resolve) => {
      const s = app2.listen(0, '127.0.0.1', () => resolve(s))
    })
    try {
      const addr2 = server2.address()
      const res2 = await fetch(`http://127.0.0.1:${addr2.port}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'superadmin', password: 'RahasiaKuat123!' }),
      })
      assert.equal(res2.status, 429)

      // Login dari IP berbeda (via trustProxy + X-Forwarded-For) berhasil dan mengembalikan cookie Secure & HttpOnly
      const app3 = createApp(db, {
        nodeEnv: 'test',
        cookieSecure: true,
        trustProxy: 1,
        disableLoginDelay: true,
        loginRateLimit: 5,
      })
      const server3 = await new Promise((resolve) => {
        const s = app3.listen(0, '127.0.0.1', () => resolve(s))
      })
      try {
        const addr3 = server3.address()
        const okLogin = await fetch(`http://127.0.0.1:${addr3.port}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.99' },
          body: JSON.stringify({ username: 'superadmin', password: 'RahasiaKuat123!' }),
        })
        assert.equal(okLogin.status, 200)
        const setCookie = okLogin.headers.get('set-cookie') || ''
        assert.match(setCookie, /HttpOnly/i)
        assert.match(setCookie, /Secure/i)
        assert.match(setCookie, /SameSite=Lax/i)
      } finally {
        await new Promise((resolve) => server3.close(resolve))
      }
    } finally {
      await new Promise((resolve) => server2.close(resolve))
    }
  })

  it('memigrasikan database lama v2 tanpa rate_limits dan audit_log sehingga login admin tetap berjalan', async () => {
    const legacyDb = createDatabaseClient({ url: ':memory:' })
    try {
      await legacyDb.exec(`
        CREATE TABLE schema_version (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
        CREATE TABLE orders (
          kode TEXT PRIMARY KEY, nama TEXT NOT NULL, wa TEXT NOT NULL, wa_norm TEXT NOT NULL,
          label TEXT DEFAULT '', tanggal TEXT NOT NULL, jam TEXT NOT NULL, alamat TEXT NOT NULL,
          catatan TEXT DEFAULT '', bayar TEXT NOT NULL, items_json TEXT NOT NULL, totals_json TEXT NOT NULL,
          status TEXT NOT NULL, stage TEXT DEFAULT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
          deleted_at TEXT DEFAULT NULL, deleted_by TEXT DEFAULT NULL, unread_admin INTEGER NOT NULL DEFAULT 0,
          unread_customer INTEGER NOT NULL DEFAULT 0, history_json TEXT NOT NULL, extra_json TEXT DEFAULT NULL
        );
        CREATE TABLE messages (
          id TEXT PRIMARY KEY, kode TEXT NOT NULL REFERENCES orders(kode) ON DELETE RESTRICT,
          from_role TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL
        );
        CREATE TABLE admins (
          id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE admin_sessions (
          id_hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL, created_at TEXT NOT NULL
        );
        INSERT INTO schema_version (version, applied_at) VALUES (1, '2026-11-27T00:00:00.000Z');
        INSERT INTO schema_version (version, applied_at) VALUES (2, '2026-11-29T00:00:00.000Z');
      `)

      await ensureSchema(legacyDb)
      await createAdmin(legacyDb, 'admin', 'NyamBox2026Admin')

      const legacyApp = createApp(legacyDb, { nodeEnv: 'test', cookieSecure: false, disableLoginDelay: true })
      const legacyServer = await new Promise((resolve) => {
        const s = legacyApp.listen(0, '127.0.0.1', () => resolve(s))
      })
      try {
        const addr = legacyServer.address()
        const res = await fetch(`http://127.0.0.1:${addr.port}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'admin', password: 'NyamBox2026Admin' }),
        })
        assert.equal(res.status, 200)
        const body = await res.json()
        assert.equal(body.admin.username, 'admin')
      } finally {
        await new Promise((resolve) => legacyServer.close(resolve))
      }
    } finally {
      legacyDb.close()
    }
  })

  it('mendukung mode sementara (ephemeral) di Vercel tanpa Turso, termasuk sesi lintas instance, serta tetap memvalidasi env Turso jika diisi', async () => {
    const prevUrl = process.env.TURSO_DATABASE_URL
    const prevToken = process.env.TURSO_AUTH_TOKEN
    try {
      delete process.env.TURSO_DATABASE_URL
      delete process.env.TURSO_AUTH_TOKEN
      const fallbackDb = createDatabaseClient({ isVercel: true })
      assert.equal(fallbackDb.isEphemeral, true)
      fallbackDb.close()

      process.env.TURSO_DATABASE_URL = 'file:data/ricebox.db'
      assert.throws(() => createDatabaseClient({ isVercel: true }), /bukan file lokal/)

      process.env.TURSO_DATABASE_URL = 'libsql://example.turso.io'
      assert.throws(() => createDatabaseClient({ isVercel: true }), /TURSO_AUTH_TOKEN belum disetel/)

      process.env.TURSO_AUTH_TOKEN = 'libsql://example.turso.io'
      assert.throws(() => createDatabaseClient({ isVercel: true }), /tertukar dengan URL/)
    } finally {
      if (prevUrl === undefined) delete process.env.TURSO_DATABASE_URL
      else process.env.TURSO_DATABASE_URL = prevUrl
      if (prevToken === undefined) delete process.env.TURSO_AUTH_TOKEN
      else process.env.TURSO_AUTH_TOKEN = prevToken
    }

    // Simulasikan 2 instance Vercel serverless terpisah dalam mode ephemeral (masing-masing DB in-memory sendiri)
    const ephDb1 = await openDatabase({ url: ':memory:', isEphemeral: true })
    const ephDb2 = await openDatabase({ url: ':memory:', isEphemeral: true })
    await seedInitialAdmin(ephDb1, undefined, undefined)
    await seedInitialAdmin(ephDb2, undefined, undefined)

    const ephApp1 = createApp(ephDb1, { nodeEnv: 'test', cookieSecure: false, disableLoginDelay: true })
    const ephApp2 = createApp(ephDb2, { nodeEnv: 'test', cookieSecure: false, disableLoginDelay: true })
    const s1 = await new Promise((resolve) => {
      const s = ephApp1.listen(0, '127.0.0.1', () => resolve(s))
    })
    const s2 = await new Promise((resolve) => {
      const s = ephApp2.listen(0, '127.0.0.1', () => resolve(s))
    })
    try {
      const loginRes = await fetch(`http://127.0.0.1:${s1.address().port}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'NyamBox2026Admin' }),
      })
      assert.equal(loginRes.status, 200)
      const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0]
      assert.ok(cookie.includes('nyambox_admin_sid='))

      // Verifikasi cookie tetap diterima di instance serverless kedua
      const meRes = await fetch(`http://127.0.0.1:${s2.address().port}/api/admin/me`, {
        headers: { Cookie: cookie },
      })
      assert.equal(meRes.status, 200)
      const meBody = await meRes.json()
      assert.equal(meBody.admin.username, 'admin')
    } finally {
      await new Promise((resolve) => s1.close(resolve))
      await new Promise((resolve) => s2.close(resolve))
      ephDb1.close()
      ephDb2.close()
    }

    const emptyDb = await openDatabase(':memory:')
    const emptyApp = createApp(emptyDb, { nodeEnv: 'test', cookieSecure: false, disableLoginDelay: true })
    const emptyServer = await new Promise((resolve) => {
      const s = emptyApp.listen(0, '127.0.0.1', () => resolve(s))
    })
    try {
      const addr = emptyServer.address()
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'NyamBox2026Admin' }),
      })
      assert.equal(res.status, 503)
      const body = await res.json()
      assert.match(body.error, /ADMIN_USER/)
    } finally {
      await new Promise((resolve) => emptyServer.close(resolve))
      emptyDb.close()
    }
  })

  it('mendukung konversi placeholder, konfigurasi SSL Supabase, deteksi DATABASE_URL, dan query statistik PostgreSQL', async () => {
    assert.equal(
      convertSqlitePlaceholdersToPg("SELECT * FROM orders WHERE kode = ? AND catatan != 'apa?' AND status = ?"),
      "SELECT * FROM orders WHERE kode = $1 AND catatan != 'apa?' AND status = $2"
    )

    const supaCfg = buildPgPoolConfig(
      'postgresql://postgres.abcdef:rahasia@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true',
      true
    )
    assert.deepEqual(supaCfg.ssl, { rejectUnauthorized: false })
    assert.equal(supaCfg.max, 5)
    assert.doesNotMatch(supaCfg.connectionString, /sslmode=|pgbouncer=/)

    const localCfg = buildPgPoolConfig('postgresql://postgres:pass@localhost:5432/ricebox', false)
    assert.equal(localCfg.ssl, false)

    const prevDbUrl = process.env.DATABASE_URL
    try {
      process.env.DATABASE_URL = 'postgresql://postgres.abc:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'
      const pgDb = createDatabaseClient({ isVercel: true })
      assert.equal(pgDb.dialect, 'postgres')
      assert.equal(pgDb.isEphemeral, false)
      await pgDb.close()

      process.env.DATABASE_URL = 'not-a-pg-url'
      assert.throws(() => createDatabaseClient({ isVercel: true }), /Connection String PostgreSQL\/Supabase/)
    } finally {
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = prevDbUrl
    }

    // Verifikasi query statistik PostgreSQL (mingguan, bulanan, dan ringkasan) valid & jumlah parameter cocok
    const captured = []
    const mockPgDb = {
      dialect: 'postgres',
      async all(sql, ...args) {
        captured.push({ sql, args })
        return [{ bucket_key: '2026-11-30', omzet: '75000', count: '2', boxes: '3' }]
      },
      async get(sql, ...args) {
        captured.push({ sql, args })
        return {
          today_omzet: '75000', today_count: '2', today_boxes: '3',
          week_omzet: '75000', week_count: '2', week_boxes: '3',
          month_omzet: '75000', month_count: '2', month_boxes: '3',
          total_omzet: '75000', total_count: '2', active_orders: '1',
          all_orders: '3', archived_orders: '1',
        }
      },
    }

    const weekStats = await getSalesStats(mockPgDb, { mode: 'week', metric: 'omzet', now: '2026-12-01T08:00:00.000Z' })
    assert.equal(weekStats.totals.omzet, 75000)
    assert.equal(weekStats.totals.count, 2)
    assert.match(captured[0].sql, /date_trunc\('week'/)
    assert.equal((captured[0].sql.match(/\?/g) || []).length, captured[0].args.length)

    await getSalesStats(mockPgDb, { mode: 'month', metric: 'count', now: '2026-12-01T08:00:00.000Z' })
    assert.match(captured[1].sql, /to_char\(.+'YYYY-MM'\)/)
    assert.equal((captured[1].sql.match(/\?/g) || []).length, captured[1].args.length)

    const summary = await getSummaryStats(mockPgDb, '2026-12-01T08:00:00.000Z')
    assert.equal(summary.allOrders, 3)
    assert.equal(summary.archivedOrders, 1)
    assert.equal(summary.today.omzet, 75000)
    assert.equal((captured[2].sql.match(/\?/g) || []).length, captured[2].args.length)
  })
})
