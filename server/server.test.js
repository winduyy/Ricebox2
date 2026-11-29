import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from './db.js'
import { createAdmin } from './auth.js'
import { createApp } from './app.js'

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
    db = openDatabase(':memory:')
    createAdmin(db, 'superadmin', 'RahasiaKuat123!')
    const app = createApp(db, {
      nodeEnv: 'test',
      cookieSecure: false,
      disableLoginDelay: true,
      generalRateLimit: 1000,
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
    const adminRow = db.prepare('SELECT id FROM admins WHERE username = ?').get('superadmin')
    db.prepare('INSERT INTO admin_sessions (id_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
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

  it('SSE mengirim event order:upsert setelah pesanan dibuat', async () => {
    const ac = new AbortController()
    const streamRes = await fetch(`${baseUrl}/api/stream`, {
      headers: { Cookie: adminCookie },
      signal: ac.signal,
    })
    assert.equal(streamRes.status, 200)

    const reader = streamRes.body.getReader()
    const decoder = new TextDecoder()

    // Buat pesanan baru sambil stream terbuka
    const createPromise = fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validOrderPayload({ nama: 'SSE Tester' })),
    })

    let received = ''
    const timeout = setTimeout(() => ac.abort(), 3000)
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        received += decoder.decode(value, { stream: true })
        if (received.includes('event: order:upsert') && received.includes('SSE Tester')) {
          break
        }
      }
    } finally {
      clearTimeout(timeout)
      ac.abort()
    }

    await createPromise
    assert.ok(received.includes('event: order:upsert'))
    assert.ok(received.includes('SSE Tester'))
  })
})
