import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { groupSales, compareToPrevious, toDate, formatCompactValue, salesToCSV } from './salesStats.js'

function mkOrder(iso, total, status = 'Pesanan Dibuat', extra = {}) {
  return {
    kode: `RBX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    createdAt: iso,
    status,
    t: { total },
    ...extra,
  }
}

describe('salesStats', () => {
  it('toDate menangani ISO string, Date, dan objek mirip Firestore Timestamp', () => {
    const d1 = toDate('2026-11-27T10:00:00.000Z')
    assert.ok(d1 instanceof Date)

    const d2 = toDate({ toDate: () => new Date(2026, 0, 15, 12, 0) })
    assert.equal(d2.getFullYear(), 2026)
    assert.equal(d2.getMonth(), 0)

    const d3 = toDate({ seconds: 1700000000 })
    assert.equal(d3.getTime(), 1700000000 * 1000)

    assert.equal(toDate(null), null)
    assert.equal(toDate('bukan-tanggal'), null)
  })

  it('menghitung minggu lintas bulan dengan benar (Senin–Minggu) dan menjaga periode kosong bernilai 0', () => {
    // now = Rabu 2 Des 2026 -> minggu terkini: Senin 30 Nov – Minggu 06 Des 2026
    const now = new Date(2026, 11, 2, 14, 0, 0)
    const orders = [
      mkOrder(new Date(2026, 10, 30, 9, 0, 0).toISOString(), 150000), // Senin 30 Nov
      mkOrder(new Date(2026, 11, 2, 12, 0, 0).toISOString(), 200000),  // Rabu 2 Des
      mkOrder(new Date(2026, 10, 23, 10, 0, 0).toISOString(), 100000), // Minggu lalu (23 Nov - 29 Nov)
    ]

    const series = groupSales(orders, 'week', now)
    assert.equal(series.length, 8)

    const currentWeek = series[7]
    assert.equal(currentWeek.label, '30 Nov – 06 Des')
    assert.equal(currentWeek.omzet, 350000)
    assert.equal(currentWeek.count, 2)

    const prevWeek = series[6]
    assert.equal(prevWeek.label, '23 Nov – 29 Nov')
    assert.equal(prevWeek.omzet, 100000)
    assert.equal(prevWeek.count, 1)

    // Periode tanpa pesanan tetap bernilai 0
    assert.equal(series[0].omzet, 0)
    assert.equal(series[0].count, 0)
  })

  it('mengabaikan pesanan Dibatalkan dan pesanan terarsip', () => {
    const now = new Date(2026, 10, 27, 12, 0, 0)
    const orders = [
      mkOrder(new Date(2026, 10, 27, 8, 0, 0).toISOString(), 100000, 'Selesai'),
      mkOrder(new Date(2026, 10, 27, 9, 0, 0).toISOString(), 500000, 'Dibatalkan'),
      mkOrder(new Date(2026, 10, 27, 10, 0, 0).toISOString(), 300000, 'Pesanan Dibuat', { deletedAt: '2026-11-27T11:00:00.000Z' }),
    ]

    const series = groupSales(orders, 'month', now)
    const currentMonth = series[5]
    assert.equal(currentMonth.omzet, 100000)
    assert.equal(currentMonth.count, 1)
  })

  it('menangani pergantian tahun untuk mode bulanan (Des 2025 -> Jan 2026)', () => {
    // now = 15 Feb 2026 -> 6 bulan terakhir: Sep 2025, Okt 2025, Nov 2025, Des 2025, Jan 2026, Feb 2026
    const now = new Date(2026, 1, 15, 10, 0, 0)
    const orders = [
      mkOrder(new Date(2025, 11, 31, 23, 0, 0).toISOString(), 400000), // 31 Des 2025
      mkOrder(new Date(2026, 0, 1, 8, 0, 0).toISOString(), 250000),   // 1 Jan 2026
    ]

    const series = groupSales(orders, 'month', now)
    assert.equal(series.length, 6)
    assert.deepEqual(
      series.map((s) => s.label),
      ['Sep 2025', 'Okt 2025', 'Nov 2025', 'Des 2025', 'Jan 2026', 'Feb 2026']
    )
    assert.equal(series[3].omzet, 400000)
    assert.equal(series[4].omzet, 250000)
    assert.equal(series[5].omzet, 0)
  })

  it('compareToPrevious menangani kenaikan, penurunan, dan pembagian nol', () => {
    const up = compareToPrevious([{ omzet: 100000 }, { omzet: 150000 }], 'omzet')
    assert.equal(up.direction, 'up')
    assert.equal(up.pct, 50)

    const down = compareToPrevious([{ omzet: 200000 }, { omzet: 150000 }], 'omzet')
    assert.equal(down.direction, 'down')
    assert.equal(down.pct, -25)

    const fromZero = compareToPrevious([{ omzet: 0 }, { omzet: 100000 }], 'omzet')
    assert.equal(fromZero.direction, 'up')
    assert.equal(fromZero.pct, null)

    const bothZero = compareToPrevious([{ omzet: 0 }, { omzet: 0 }], 'omzet')
    assert.equal(bothZero.direction, 'flat')
    assert.equal(bothZero.pct, 0)
  })

  it('formatCompactValue & salesToCSV bekerja sesuai format', () => {
    assert.equal(formatCompactValue(750000, 'omzet'), '750rb')
    assert.equal(formatCompactValue(1200000, 'omzet'), '1,2jt')
    assert.equal(formatCompactValue(14, 'count'), '14')

    const csv = salesToCSV([{ label: 'Jan 2026', omzet: 500000, count: 4 }])
    assert.equal(csv, 'periode,omzet,jumlah pesanan\r\nJan 2026,500000,4')
  })
})
