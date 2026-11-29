import crypto from 'node:crypto'

export const ADMIN_COOKIE_NAME = 'nyambox_admin_sid'

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex')
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex')
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false
  }
  const bufA = Buffer.from(a, 'hex')
  const bufB = Buffer.from(b, 'hex')
  if (bufA.length !== bufB.length || bufA.length === 0) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return safeEqualHex(derived, hash)
}

export function validateAdminPassword(password) {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Password admin minimal 10 karakter.'
  }
  if (password.toLowerCase() === 'admin123') {
    return 'Password tidak boleh menggunakan password default "admin123".'
  }
  return null
}

export function seedInitialAdmin(db, username = process.env.ADMIN_USER, password = process.env.ADMIN_PASSWORD) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM admins').get().c
  if (count > 0) return { seeded: false, reason: 'already_exists' }

  if (!username || !password) {
    console.warn('[auth] Tabel admins kosong dan ADMIN_USER / ADMIN_PASSWORD belum disetel di .env.')
    return { seeded: false, reason: 'missing_env' }
  }

  const err = validateAdminPassword(password)
  if (err) {
    console.warn(`[auth] Admin awal tidak dibuat: ${err}`)
    return { seeded: false, reason: err }
  }

  const cleanUser = username.trim().toLowerCase()
  db.prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?)').run(
    cleanUser,
    hashPassword(password),
    new Date().toISOString()
  )
  console.log(`[auth] Admin awal "${cleanUser}" berhasil dibuat.`)
  return { seeded: true, username: cleanUser }
}

export function createAdmin(db, username, password) {
  const cleanUser = String(username || '').trim().toLowerCase()
  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 50) {
    throw new Error('Username harus 3–50 karakter.')
  }
  const err = validateAdminPassword(password)
  if (err) throw new Error(err)

  db.prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?)').run(
    cleanUser,
    hashPassword(password),
    new Date().toISOString()
  )
  return cleanUser
}

export function updateAdminPassword(db, username, newPassword) {
  const cleanUser = String(username || '').trim().toLowerCase()
  const err = validateAdminPassword(newPassword)
  if (err) throw new Error(err)

  const res = db.prepare('UPDATE admins SET password_hash = ? WHERE username = ?').run(
    hashPassword(newPassword),
    cleanUser
  )
  if (res.changes === 0) throw new Error(`Admin "${cleanUser}" tidak ditemukan.`)
  return cleanUser
}

export function verifyAdminSession(db, rawSid) {
  if (!rawSid || typeof rawSid !== 'string') return null
  const idHash = sha256(rawSid)
  const row = db.prepare(`
    SELECT s.id_hash, s.expires_at, a.id AS admin_id, a.username
    FROM admin_sessions s
    JOIN admins a ON a.id = s.admin_id
    WHERE s.id_hash = ?
  `).get(idHash)

  if (!row) return null
  if (!safeEqualHex(row.id_hash, idHash)) return null
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM admin_sessions WHERE id_hash = ?').run(idHash)
    return null
  }
  return { id: row.admin_id, username: row.username, idHash: row.id_hash }
}

export function verifyCustomerToken(db, kode, rawToken) {
  if (!kode || !rawToken || typeof rawToken !== 'string') return false
  const tokenHash = sha256(rawToken)
  const rows = db.prepare('SELECT token_hash FROM order_tokens WHERE kode = ?').all(kode)
  return rows.some((r) => safeEqualHex(r.token_hash, tokenHash))
}
