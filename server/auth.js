import crypto from 'node:crypto'

export const ADMIN_COOKIE_NAME = 'nyambox_admin_sid'
export const DEMO_ADMIN_USER = 'admin'
export const DEMO_ADMIN_PASSWORD = 'NyamBox2026Admin'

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

export async function seedInitialAdmin(db, username = process.env.ADMIN_USER, password = process.env.ADMIN_PASSWORD) {
  const row = await db.get('SELECT COUNT(*) AS c FROM admins')
  if (Number(row?.c || 0) > 0) return { seeded: false, reason: 'already_exists' }

  const effectiveUser = username || (db?.isEphemeral ? DEMO_ADMIN_USER : undefined)
  const effectivePass = password || (db?.isEphemeral ? DEMO_ADMIN_PASSWORD : undefined)

  if (!effectiveUser || !effectivePass) {
    console.warn('[auth] Tabel admins kosong dan ADMIN_USER / ADMIN_PASSWORD belum disetel di env.')
    return { seeded: false, reason: 'missing_env' }
  }

  const err = validateAdminPassword(effectivePass)
  if (err) {
    console.warn(`[auth] Admin awal tidak dibuat: ${err}`)
    return { seeded: false, reason: err }
  }

  const cleanUser = effectiveUser.trim().toLowerCase()
  const res = await db.run(
    'INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING',
    cleanUser,
    hashPassword(effectivePass),
    new Date().toISOString()
  )
  if (res.changes === 0) return { seeded: false, reason: 'already_exists' }
  console.log(`[auth] Admin awal "${cleanUser}" berhasil dibuat${db?.isEphemeral ? ' (mode sementara/demo)' : ''}.`)
  return { seeded: true, username: cleanUser }
}

export async function createAdmin(db, username, password) {
  const cleanUser = String(username || '').trim().toLowerCase()
  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 50) {
    throw new Error('Username harus 3–50 karakter.')
  }
  const err = validateAdminPassword(password)
  if (err) throw new Error(err)

  await db.run(
    'INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?)',
    cleanUser,
    hashPassword(password),
    new Date().toISOString()
  )
  return cleanUser
}

export async function updateAdminPassword(db, username, newPassword) {
  const cleanUser = String(username || '').trim().toLowerCase()
  const err = validateAdminPassword(newPassword)
  if (err) throw new Error(err)

  const res = await db.run(
    'UPDATE admins SET password_hash = ? WHERE username = ?',
    hashPassword(newPassword),
    cleanUser
  )
  if (res.changes === 0) throw new Error(`Admin "${cleanUser}" tidak ditemukan.`)
  return cleanUser
}

function getEphemeralSessionSecret() {
  const base = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || DEMO_ADMIN_PASSWORD
  return crypto.createHash('sha256').update(`${base}:nyambox-ephemeral-sid`).digest()
}

export function createAdminSessionToken(db, username, expiresAtIso) {
  if (!db?.isEphemeral) return randomToken(32)
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: new Date(expiresAtIso).getTime(), n: randomToken(8) })
  ).toString('base64url')
  const sig = crypto.createHmac('sha256', getEphemeralSessionSecret()).update(payload).digest('hex')
  return `eph.${payload}.${sig}`
}

async function verifyEphemeralSessionToken(db, rawSid) {
  if (!db?.isEphemeral || typeof rawSid !== 'string' || !rawSid.startsWith('eph.')) return null
  const parts = rawSid.split('.')
  if (parts.length !== 3) return null
  const [, payload, sig] = parts
  const expected = crypto.createHmac('sha256', getEphemeralSessionSecret()).update(payload).digest('hex')
  if (!safeEqualHex(sig, expected)) return null
  let data
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (!data?.u || typeof data.exp !== 'number' || data.exp <= Date.now()) return null
  const admin = await db.get('SELECT id, username FROM admins WHERE username = ?', String(data.u).toLowerCase())
  if (!admin) return null
  return { id: admin.id, username: admin.username, idHash: sha256(rawSid) }
}

export async function verifyAdminSession(db, rawSid) {
  if (!rawSid || typeof rawSid !== 'string') return null
  const idHash = sha256(rawSid)
  const row = await db.get(
    `
    SELECT s.id_hash, s.expires_at, a.id AS admin_id, a.username
    FROM admin_sessions s
    JOIN admins a ON a.id = s.admin_id
    WHERE s.id_hash = ?
  `,
    idHash
  )

  if (!row) {
    return verifyEphemeralSessionToken(db, rawSid)
  }
  if (!safeEqualHex(row.id_hash, idHash)) return null
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.run('DELETE FROM admin_sessions WHERE id_hash = ?', idHash)
    return null
  }
  return { id: row.admin_id, username: row.username, idHash: row.id_hash }
}

export async function verifyCustomerToken(db, kode, rawToken) {
  if (!kode || !rawToken || typeof rawToken !== 'string') return false
  const tokenHash = sha256(rawToken)
  const rows = await db.all('SELECT token_hash FROM order_tokens WHERE kode = ?', kode)
  return rows.some((r) => safeEqualHex(r.token_hash, tokenHash))
}
