import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from './db.js'
import { createAdmin } from './auth.js'
import { createApp } from './app.js'
import { weekStart, monthStart, buildPeriods, getSalesStats, getSummaryStats, toWibParts } from './stats.js'

async function insertOrder(db, { kode, createdAt, total = 50000, boxes = 2, status = 'Selesai', deletedAt = null }) {
  await db.run(
    `
    INSERT INTO orders (
      kode, nama, wa, wa_norm, label, tanggal, jam, alamat, catatan, bayar,
      items_json, totals_json, status, created_at, updated_at, deleted_at,
      unread_admin, unread_customer, history_json
    ) VALUES (?, ?, ?, ?, '', ?, '11:30', 'Jl. Test', '', 'transfer', ?, ?, ?, ?, ?, ?, 0, 0, ?)
  `,
    kode,
    'Tester',
    '081234567890',
    '6281234567890',
    createdAt.slice(0, 10),
    JSON.stringify([{ id: 1, name: 'Ricebox Ayam Katsu', qty: boxes, unit: 25000 }]),
    JSON.stringify({ boxes, items: boxes, subtotal: total, diskon: 0, ongkir: 0, total }),
    status,
    createdAt,
    createdAt,
    deletedAt,
    JSON.stringify([{ status, at: createdAt }])
  )
}

describe('server/stats pure functions (Asia/Jakarta WIB)', () => {
  it('weekStart menempatkan hari Minggu ke minggu sebelumnya (Senin–Minggu) dan menangani batas UTC/WIB', () => {
    // Minggu 29 Nov 2026 12:00 WIB (05:00 UTC) -> Senin 23 Nov 2026 00:00 WIB
    const sundayWib = new Date('2026-11-29T05:00:00.000Z')
    const ws1 = toWibParts(weekStart(sundayWib))
    assert.deepEqual([ws1.year, ws1.month, ws1.day, ws1.dayOfWeek], [2026, 10, 23, 1])

    // 29 Nov 2026 17:30 UTC = 30 Nov 2026 00:30 WIB (Senin!) -> Senin 30 Nov 2026 00:00 WIB
    const mondayEarlyWib = new Date('2026-11-29T17:30:00.000Z')
    const ws2 = toWibParts(weekStart(mondayEarlyWib))
    assert.deepEqual([ws2.year, ws2.month, ws2.day, ws2.dayOfWeek], [2026, 10, 30, 1])

    // 29 Nov 2026 16:30 UTC = 29 Nov 2026 23:30 WIB (Minggu!) -> Senin 23 Nov 2026 00:00 WIB
    const sundayLateWib = new Date('2026-11-29T16:30:00.000Z')
    const ws3 = toWibParts(weekStart(sundayLateWib))
    assert.deepEqual([ws3.year, ws3.month, ws3.day, ws3.dayOfWeek], [2026, 10, 23, 1])
  })

  it('weekStart dan buildPeriods menangani minggu lintas bulan dan pergantian tahun', () => {
    // Kamis 1 Jan 2026 WIB -> minggu dimulai Senin 29 Des 2025
    const jan1Wib = new Date('2026-01-01T03:00:00.000Z')
    const ws = toWibParts(weekStart(jan1Wib))
    assert.deepEqual([ws.year, ws.month, ws.day], [2025, 11, 29])

    const ms = toWibParts(monthStart(jan1Wib))
    assert.deepEqual([ms.year, ms.month, ms.day], [2026, 0, 1])

    // 6 bulan berakhir Feb 2026 -> Sep 2025 .. Feb 2026
    const feb2026 = new Date('2026-02-15T05:00:00.000Z')
    const months = buildPeriods('month', feb2026, 6)
    assert.deepEqual(
      months.map((m) => m.label),
      ['Sep 2025', 'Okt 2025', 'Nov 2025', 'Des 2025', 'Jan 2026', 'Feb 2026']
    )
    assert.equal(months[5].isCurrent, true)
    assert.equal(months[4].isCurrent, false)
  })
})

describe('server/stats SQL aggregation & HTTP endpoints', () => {
  let db
  let server
  let baseUrl
  let adminCookie

  before(async () => {
    db = await openDatabase(':memory:')
    await createAdmin(db, 'adminstats', 'RahasiaKuat123!')

    const app = createApp(db, {
      nodeEnv: 'test',
      cookieSecure: false,
      disableLoginDelay: true,
    })

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        baseUrl = `http://127.0.0.1:${addr.port}`
        resolve()
      })
    })

    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'adminstats', password: 'RahasiaKuat123!' }),
    })
    assert.equal(loginRes.status, 200)
    adminCookie = loginRes.headers.get('set-cookie').split(';')[0]
  })

  after(async () => {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  })

  it('mengagregasi > 300 pesanan di SQL, mengisi celah 0, dan mengabaikan Dibatalkan/arsip', async () => {
    const testDb = await openDatabase(':memory:')
    const now = new Date('2026-12-02T05:00:00.000Z') // Rabu 2 Des 2026 12:00 WIB

    // 320 pesanan di minggu berjalan (Senin 30 Nov - Minggu 6 Des)
    for (let i = 0; i < 320; i++) {
      await insertOrder(testDb, {
        kode: `RBX-BULK-${i}`,
        createdAt: '2026-12-01T04:00:00.000Z',
        total: 25000,
        boxes: 1,
        status: 'Selesai',
      })
    }

    // Pesanan di minggu sebelumnya (23-29 Nov)
    await insertOrder(testDb, {
      kode: 'RBX-PREV-1',
      createdAt: '2026-11-25T05:00:00.000Z',
      total: 4000000,
      boxes: 100,
      status: 'Pesanan Dibuat',
    })

    // Pesanan Dibatalkan & Diarsipkan harus diabaikan
    await insertOrder(testDb, {
      kode: 'RBX-CANC-1',
      createdAt: '2026-12-01T05:00:00.000Z',
      total: 999000,
      boxes: 10,
      status: 'Dibatalkan',
    })
    await insertOrder(testDb, {
      kode: 'RBX-ARCH-1',
      createdAt: '2026-12-01T06:00:00.000Z',
      total: 888000,
      boxes: 10,
      status: 'Selesai',
      deletedAt: '2026-12-01T07:00:00.000Z',
    })

    const stats = await getSalesStats(testDb, { mode: 'week', metric: 'omzet', periods: 8, now })
    assert.equal(stats.tz, 'Asia/Jakarta')
    assert.equal(stats.periods.length, 8)
    assert.equal(stats.periods[0].omzet, 0)
    assert.equal(stats.periods[0].count, 0)

    const cur = stats.periods[7]
    assert.equal(cur.count, 320)
    assert.equal(cur.omzet, 8000000)
    assert.equal(cur.avgOrder, 25000)

    const prev = stats.periods[6]
    assert.equal(prev.count, 1)
    assert.equal(prev.omzet, 4000000)
    assert.equal(stats.previousChangePct.omzet, 100)

    const summary = await getSummaryStats(testDb, now)
    assert.equal(summary.week.count, 320)
    assert.equal(summary.week.omzet, 8000000)
    assert.equal(summary.activeOrders, 1) // RBX-PREV-1 berstatus Pesanan Dibuat

    testDb.close()
  })

  it('endpoint admin stats menolak non-admin, memvalidasi query zod, dan mengembalikan data valid', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/stats/sales`)
    assert.equal(unauth.status, 401)

    const badMode = await fetch(`${baseUrl}/api/admin/stats/sales?mode=year`, {
      headers: { Cookie: adminCookie },
    })
    assert.equal(badMode.status, 400)

    const badPeriods = await fetch(`${baseUrl}/api/admin/stats/sales?mode=month&periods=25`, {
      headers: { Cookie: adminCookie },
    })
    assert.equal(badPeriods.status, 400)

    // Buat 1 pesanan untuk hari ini
    await insertOrder(db, {
      kode: 'RBX-HTTP-1',
      createdAt: new Date().toISOString(),
      total: 75000,
      boxes: 3,
      status: 'Diantar',
    })

    const okSales = await fetch(`${baseUrl}/api/admin/stats/sales?mode=week&metric=omzet&periods=8`, {
      headers: { Cookie: adminCookie },
    })
    assert.equal(okSales.status, 200)
    const salesJson = await okSales.json()
    assert.equal(salesJson.tz, 'Asia/Jakarta')
    assert.equal(salesJson.periods.length, 8)
    assert.equal(salesJson.totals.omzet, 75000)
    assert.equal(salesJson.totals.count, 1)
    assert.equal(salesJson.previousChangePct.omzet, null)

    const okSummary = await fetch(`${baseUrl}/api/admin/stats/summary`, {
      headers: { Cookie: adminCookie },
    })
    assert.equal(okSummary.status, 200)
    const sumJson = await okSummary.json()
    assert.equal(sumJson.today.omzet, 75000)
    assert.equal(sumJson.activeOrders, 1)
    assert.equal(sumJson.avgOrderValue, 75000)
  })
})
