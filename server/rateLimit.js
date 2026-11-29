/**
 * Rate limiter berbasis tabel `rate_limits` di database (aman untuk serverless multi-instance).
 */
export function createDbRateLimiter(db, { prefix, windowMs, limit, message }) {
  return async (req, res, next) => {
    try {
      const ip = req.ip || req.socket?.remoteAddress || 'unknown'
      const key = `${prefix}:${ip}`
      const now = Date.now()
      const row = await db.get(
        `
        INSERT INTO rate_limits (key, window_start, count)
        VALUES (?, ?, 1)
        ON CONFLICT(key) DO UPDATE SET
          count = CASE WHEN (? - rate_limits.window_start) >= ? THEN 1 ELSE rate_limits.count + 1 END,
          window_start = CASE WHEN (? - rate_limits.window_start) >= ? THEN ? ELSE rate_limits.window_start END
        RETURNING count, window_start
        `,
        key,
        now,
        now,
        windowMs,
        now,
        windowMs,
        now
      )

      const count = Number(row?.count || 1)
      res.setHeader('RateLimit-Limit', String(limit))
      res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - count)))
      if (count > limit) {
        return res.status(429).json({ error: message })
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}
