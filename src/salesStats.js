import { CANCELLED } from '../shared/pricing.js'

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/**
 * Konversi nilai tanggal (ISO string, Date, timestamp, atau Firestore-like Timestamp) ke Date lokal.
 */
export function toDate(val) {
  if (!val) return null
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      const d = val.toDate()
      return Number.isNaN(d?.getTime?.()) ? null : d
    }
    if (typeof val.seconds === 'number') {
      return new Date(val.seconds * 1000)
    }
  }
  const d = new Date(val)
  return Number.isNaN(d.getTime()) ? null : d
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function formatDayMonth(d) {
  return `${pad2(d.getDate())} ${MONTHS_ID[d.getMonth()]}`
}

function toLocalDateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/**
 * Buat 8 bucket mingguan (Senin–Minggu) atau 6 bucket bulanan berakhir di `now` (zona waktu lokal).
 */
function buildBuckets(mode, now) {
  const ref = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const buckets = []

  if (mode === 'month') {
    for (let i = 5; i >= 0; i--) {
      const start = new Date(ref.getFullYear(), ref.getMonth() - i, 1, 0, 0, 0, 0)
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59, 999)
      buckets.push({
        key: `${start.getFullYear()}-${pad2(start.getMonth() + 1)}`,
        label: `${MONTHS_ID[start.getMonth()]} ${start.getFullYear()}`,
        shortLabel: `${MONTHS_ID[start.getMonth()]} '${String(start.getFullYear()).slice(-2)}`,
        start,
        end,
        omzet: 0,
        count: 0,
      })
    }
    return buckets
  }

  // mode === 'week' (8 minggu terakhir, mulai Senin)
  const diffToMonday = (ref.getDay() + 6) % 7
  const currentMonday = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - diffToMonday, 0, 0, 0, 0)

  for (let i = 7; i >= 0; i--) {
    const start = new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() - i * 7, 0, 0, 0, 0)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999)
    buckets.push({
      key: toLocalDateKey(start),
      label: `${formatDayMonth(start)} – ${formatDayMonth(end)}`,
      shortLabel: formatDayMonth(start),
      start,
      end,
      omzet: 0,
      count: 0,
    })
  }
  return buckets
}

/**
 * Kelompokkan pesanan per minggu (8 minggu) atau per bulan (6 bulan).
 * Mengabaikan pesanan berstatus Dibatalkan dan pesanan terarsip.
 */
export function groupSales(orders = [], mode = 'week', now = new Date()) {
  const buckets = buildBuckets(mode === 'month' ? 'month' : 'week', now)
  if (!Array.isArray(orders) || orders.length === 0) return buckets

  for (const order of orders) {
    if (!order || order.status === CANCELLED || order.deletedAt) continue
    const dt = toDate(order.createdAt)
    if (!dt) continue

    const ts = dt.getTime()
    const bucket = buckets.find((b) => ts >= b.start.getTime() && ts <= b.end.getTime())
    if (!bucket) continue

    bucket.omzet += Number(order.t?.total || 0)
    bucket.count += 1
  }

  return buckets
}

/**
 * Bandingkan periode terkini dengan periode sebelumnya.
 */
export function compareToPrevious(series = [], metric = 'omzet') {
  if (!Array.isArray(series) || series.length < 2) {
    return { current: 0, previous: 0, diff: 0, pct: 0, direction: 'flat' }
  }
  const current = Number(series[series.length - 1]?.[metric] || 0)
  const previous = Number(series[series.length - 2]?.[metric] || 0)
  const diff = current - previous

  if (previous === 0) {
    if (current === 0) return { current: 0, previous: 0, diff: 0, pct: 0, direction: 'flat' }
    return { current, previous: 0, diff, pct: null, direction: 'up' }
  }

  const pct = Math.round(((current - previous) / previous) * 1000) / 10
  const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'
  return { current, previous, diff, pct, direction }
}

/**
 * Format nilai ringkas untuk sumbu Y grafik ("750rb", "1,2jt", atau angka).
 */
export function formatCompactValue(value, metric = 'omzet') {
  const n = Number(value || 0)
  if (metric === 'count') return String(Math.round(n))
  if (n === 0) return '0'
  if (n >= 1_000_000) {
    const jt = (n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1).replace('.', ',')
    return `${jt}jt`
  }
  if (n >= 1_000) {
    const rb = Math.round(n / 1_000)
    return `${rb}rb`
  }
  return String(n)
}

/**
 * Ekspor data grafik ke format CSV (kolom: periode, omzet, jumlah pesanan).
 */
export function salesToCSV(series = []) {
  const esc = (v) => {
    const s = String(v ?? '').replace(/"/g, '""')
    return /[",\n\r]/.test(s) ? `"${s}"` : s
  }
  const lines = ['periode,omzet,jumlah pesanan']
  for (const item of series) {
    lines.push([item.label, item.omzet, item.count].map(esc).join(','))
  }
  return lines.join('\r\n')
}
