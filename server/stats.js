import { CANCELLED } from '../shared/pricing.js'

export const BUSINESS_TZ = 'Asia/Jakarta'
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toDateObj(input) {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) {
    throw new Error('Tanggal tidak valid')
  }
  return d
}

/**
 * Ambil komponen tanggal/waktu di zona waktu Asia/Jakarta (WIB, UTC+7).
 */
export function toWibParts(date) {
  const d = toDateObj(date)
  const wib = new Date(d.getTime() + WIB_OFFSET_MS)
  return {
    year: wib.getUTCFullYear(),
    month: wib.getUTCMonth(), // 0..11
    day: wib.getUTCDate(),
    dayOfWeek: wib.getUTCDay(), // 0=Minggu .. 6=Sabtu
    hour: wib.getUTCHours(),
    minute: wib.getUTCMinutes(),
    second: wib.getUTCSeconds(),
  }
}

/**
 * Konversi waktu dinding WIB (year, month 0-indexed, day, ...) ke Date UTC.
 */
export function wibWallToDate(year, month, day, hour = 0, minute = 0, second = 0, ms = 0) {
  return new Date(Date.UTC(year, month, day, hour, minute, second, ms) - WIB_OFFSET_MS)
}

function toWibDateKey(date) {
  const p = toWibParts(date)
  return `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)}`
}

function toWibSqlDateTime(date) {
  const p = toWibParts(date)
  return `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`
}

/**
 * Awal minggu (Senin 00:00:00.000 WIB) untuk tanggal yang diberikan.
 * Hari Minggu masuk ke minggu sebelumnya (Senin–Minggu).
 */
export function weekStart(date) {
  const p = toWibParts(date)
  const diffToMonday = (p.dayOfWeek + 6) % 7
  return wibWallToDate(p.year, p.month, p.day - diffToMonday, 0, 0, 0, 0)
}

/**
 * Awal bulan (tanggal 1, 00:00:00.000 WIB) untuk tanggal yang diberikan.
 */
export function monthStart(date) {
  const p = toWibParts(date)
  return wibWallToDate(p.year, p.month, 1, 0, 0, 0, 0)
}

/**
 * Buat daftar n periode berurutan (Senin–Minggu atau bulanan) berakhir di periode `now` (WIB).
 */
export function buildPeriods(mode = 'week', now = new Date(), n) {
  const isMonth = mode === 'month'
  const count = Number.isInteger(n) && n > 0 ? n : isMonth ? 6 : 8
  const periods = []

  if (isMonth) {
    const curStart = monthStart(now)
    const cp = toWibParts(curStart)
    for (let i = count - 1; i >= 0; i--) {
      const start = wibWallToDate(cp.year, cp.month - i, 1, 0, 0, 0, 0)
      const end = wibWallToDate(cp.year, cp.month - i + 1, 0, 23, 59, 59, 999)
      const sp = toWibParts(start)
      periods.push({
        key: `${sp.year}-${pad2(sp.month + 1)}`,
        label: `${MONTHS_ID[sp.month]} ${sp.year}`,
        shortLabel: `${MONTHS_ID[sp.month]} '${String(sp.year).slice(-2)}`,
        start,
        end,
        isCurrent: i === 0,
      })
    }
    return periods
  }

  const curStart = weekStart(now)
  const cp = toWibParts(curStart)
  for (let i = count - 1; i >= 0; i--) {
    const start = wibWallToDate(cp.year, cp.month, cp.day - i * 7, 0, 0, 0, 0)
    const end = wibWallToDate(cp.year, cp.month, cp.day - i * 7 + 6, 23, 59, 59, 999)
    const sp = toWibParts(start)
    const ep = toWibParts(end)
    periods.push({
      key: toWibDateKey(start),
      label: `${pad2(sp.day)} ${MONTHS_ID[sp.month]} – ${pad2(ep.day)} ${MONTHS_ID[ep.month]}`,
      shortLabel: `${pad2(sp.day)} ${MONTHS_ID[sp.month]}`,
      start,
      end,
      isCurrent: i === 0,
    })
  }
  return periods
}

function calcPctChange(current, previous) {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/**
 * Agregasi penjualan per minggu atau per bulan langsung dari SQLite (zona waktu WIB).
 */
export async function getSalesStats(db, options = {}) {
  const mode = options.mode === 'month' ? 'month' : 'week'
  const metric = options.metric === 'count' ? 'count' : 'omzet'
  const maxPeriods = mode === 'month' ? 24 : 26
  const defaultPeriods = mode === 'month' ? 6 : 8
  const rawPeriods = options.periods ?? defaultPeriods
  const periodsCount = Math.min(Math.max(Number(rawPeriods) || defaultPeriods, 1), maxPeriods)
  const includeArchived = Boolean(options.includeArchived)
  const now = options.now ? toDateObj(options.now) : new Date()

  const buckets = buildPeriods(mode, now, periodsCount)
  const isPg = db.dialect === 'postgres'
  let rows

  if (isPg) {
    const rangeStartIso = buckets[0].start.toISOString()
    const rangeEndIso = buckets[buckets.length - 1].end.toISOString()
    const wibTsExpr = "((created_at::timestamptz) AT TIME ZONE 'Asia/Jakarta')"
    const bucketExpr =
      mode === 'month'
        ? `to_char(${wibTsExpr}, 'YYYY-MM')`
        : `to_char(date_trunc('week', ${wibTsExpr}), 'YYYY-MM-DD')`

    const where = [
      'status != ?',
      'created_at::timestamptz >= ?::timestamptz',
      'created_at::timestamptz <= ?::timestamptz',
    ]
    if (!includeArchived) {
      where.push('deleted_at IS NULL')
    }

    rows = await db.all(
      `
        SELECT
          ${bucketExpr} AS bucket_key,
          COALESCE(SUM(COALESCE(((totals_json::jsonb)->>'total')::bigint, 0)), 0) AS omzet,
          COUNT(*) AS count,
          COALESCE(SUM(COALESCE(((totals_json::jsonb)->>'boxes')::bigint, 0)), 0) AS boxes
        FROM orders
        WHERE ${where.join(' AND ')}
        GROUP BY bucket_key
      `,
      CANCELLED,
      rangeStartIso,
      rangeEndIso
    )
  } else {
    const rangeStartWib = toWibSqlDateTime(buckets[0].start)
    const rangeEndWib = toWibSqlDateTime(buckets[buckets.length - 1].end)

    const bucketExpr =
      mode === 'month'
        ? "strftime('%Y-%m', datetime(created_at, '+7 hours'))"
        : "date(datetime(created_at, '+7 hours'), 'weekday 0', '-6 days')"

    const where = [
      'status != ?',
      "datetime(created_at, '+7 hours') >= ?",
      "datetime(created_at, '+7 hours') <= ?",
    ]
    if (!includeArchived) {
      where.push('deleted_at IS NULL')
    }

    rows = await db.all(
      `
        SELECT
          ${bucketExpr} AS bucket_key,
          COALESCE(SUM(CAST(COALESCE(json_extract(totals_json, '$.total'), 0) AS INTEGER)), 0) AS omzet,
          COUNT(*) AS count,
          COALESCE(SUM(CAST(COALESCE(json_extract(totals_json, '$.boxes'), 0) AS INTEGER)), 0) AS boxes
        FROM orders
        WHERE ${where.join(' AND ')}
        GROUP BY bucket_key
      `,
      CANCELLED,
      rangeStartWib,
      rangeEndWib
    )
  }

  const byKey = new Map(rows.map((r) => [r.bucket_key, r]))

  let totalOmzet = 0
  let totalCount = 0

  const periods = buckets.map((b) => {
    const row = byKey.get(b.key)
    const omzet = Number(row?.omzet || 0)
    const count = Number(row?.count || 0)
    const boxes = Number(row?.boxes || 0)
    totalOmzet += omzet
    totalCount += count

    return {
      key: b.key,
      label: b.label,
      shortLabel: b.shortLabel,
      start: b.start.toISOString(),
      end: b.end.toISOString(),
      isCurrent: b.isCurrent,
      omzet,
      count,
      boxes,
      avgOrder: count > 0 ? Math.round(omzet / count) : 0,
    }
  })

  const avgPerPeriod =
    periods.length > 0
      ? metric === 'count'
        ? Math.round((totalCount / periods.length) * 10) / 10
        : Math.round(totalOmzet / periods.length)
      : 0

  const last = periods[periods.length - 1]
  const prev = periods.length >= 2 ? periods[periods.length - 2] : null

  return {
    mode,
    tz: BUSINESS_TZ,
    periods,
    totals: {
      omzet: totalOmzet,
      count: totalCount,
      avgPerPeriod,
    },
    previousChangePct: {
      omzet: prev ? calcPctChange(last.omzet, prev.omzet) : null,
      count: prev ? calcPctChange(last.count, prev.count) : null,
    },
  }
}

/**
 * Ringkasan statistik penjualan: hari ini, minggu ini, bulan ini, pesanan aktif, dan rata-rata nilai pesanan.
 */
export async function getSummaryStats(db, nowInput = new Date()) {
  const now = toDateObj(nowInput)
  const p = toWibParts(now)

  const todayStartDate = wibWallToDate(p.year, p.month, p.day, 0, 0, 0, 0)
  const todayEndDate = wibWallToDate(p.year, p.month, p.day, 23, 59, 59, 999)

  const wkStartDate = weekStart(now)
  const wp = toWibParts(wkStartDate)
  const wkEndDate = wibWallToDate(wp.year, wp.month, wp.day + 6, 23, 59, 59, 999)

  const moStartDate = monthStart(now)
  const mp = toWibParts(moStartDate)
  const moEndDate = wibWallToDate(mp.year, mp.month + 1, 0, 23, 59, 59, 999)

  const isPg = db.dialect === 'postgres'
  const todayStart = isPg ? todayStartDate.toISOString() : toWibSqlDateTime(todayStartDate)
  const todayEnd = isPg ? todayEndDate.toISOString() : toWibSqlDateTime(todayEndDate)
  const wkStart = isPg ? wkStartDate.toISOString() : toWibSqlDateTime(wkStartDate)
  const wkEnd = isPg ? wkEndDate.toISOString() : toWibSqlDateTime(wkEndDate)
  const moStart = isPg ? moStartDate.toISOString() : toWibSqlDateTime(moStartDate)
  const moEnd = isPg ? moEndDate.toISOString() : toWibSqlDateTime(moEndDate)

  const dateExpr = isPg ? 'created_at::timestamptz' : "datetime(created_at, '+7 hours')"
  const boundExpr = isPg ? '?::timestamptz' : '?'
  const totalExpr = isPg
    ? "COALESCE(((totals_json::jsonb)->>'total')::bigint, 0)"
    : "CAST(COALESCE(json_extract(totals_json, '$.total'), 0) AS INTEGER)"
  const boxesExpr = isPg
    ? "COALESCE(((totals_json::jsonb)->>'boxes')::bigint, 0)"
    : "CAST(COALESCE(json_extract(totals_json, '$.boxes'), 0) AS INTEGER)"

  const row = await db.get(
    `
      SELECT
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN ${totalExpr} ELSE 0 END), 0) AS today_omzet,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN 1 ELSE 0 END), 0) AS today_count,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN ${boxesExpr} ELSE 0 END), 0) AS today_boxes,

        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN ${totalExpr} ELSE 0 END), 0) AS week_omzet,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN 1 ELSE 0 END), 0) AS week_count,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN ${boxesExpr} ELSE 0 END), 0) AS week_boxes,

        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN ${totalExpr} ELSE 0 END), 0) AS month_omzet,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN 1 ELSE 0 END), 0) AS month_count,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? AND ${dateExpr} BETWEEN ${boundExpr} AND ${boundExpr} THEN ${boxesExpr} ELSE 0 END), 0) AS month_boxes,

        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? THEN ${totalExpr} ELSE 0 END), 0) AS total_omzet,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status != ? THEN 1 ELSE 0 END), 0) AS total_count,
        COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status IN ('Pesanan Dibuat', 'Diantar') THEN 1 ELSE 0 END), 0) AS active_orders,
        COUNT(*) AS all_orders,
        COALESCE(SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS archived_orders
      FROM orders
    `,
    CANCELLED, todayStart, todayEnd,
    CANCELLED, todayStart, todayEnd,
    CANCELLED, todayStart, todayEnd,
    CANCELLED, wkStart, wkEnd,
    CANCELLED, wkStart, wkEnd,
    CANCELLED, wkStart, wkEnd,
    CANCELLED, moStart, moEnd,
    CANCELLED, moStart, moEnd,
    CANCELLED, moStart, moEnd,
    CANCELLED,
    CANCELLED
  )

  const totalOrders = Number(row?.total_count || 0)
  const totalOmzet = Number(row?.total_omzet || 0)

  return {
    tz: BUSINESS_TZ,
    today: {
      omzet: Number(row?.today_omzet || 0),
      count: Number(row?.today_count || 0),
      boxes: Number(row?.today_boxes || 0),
    },
    week: {
      omzet: Number(row?.week_omzet || 0),
      count: Number(row?.week_count || 0),
      boxes: Number(row?.week_boxes || 0),
    },
    month: {
      omzet: Number(row?.month_omzet || 0),
      count: Number(row?.month_count || 0),
      boxes: Number(row?.month_boxes || 0),
    },
    activeOrders: Number(row?.active_orders || 0),
    avgOrderValue: totalOrders > 0 ? Math.round(totalOmzet / totalOrders) : 0,
    totalOrders,
    totalOmzet,
    allOrders: Number(row?.all_orders || 0),
    archivedOrders: Number(row?.archived_orders || 0),
  }
}
