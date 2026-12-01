import { createClient } from '@libsql/client'
import pg from 'pg'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const { Pool } = pg

const MIGRATIONS = [
  {
    version: 1,
    async up(db) {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS orders (
          kode TEXT PRIMARY KEY,
          nama TEXT NOT NULL,
          wa TEXT NOT NULL,
          wa_norm TEXT NOT NULL,
          label TEXT DEFAULT '',
          tanggal TEXT NOT NULL,
          jam TEXT NOT NULL,
          alamat TEXT NOT NULL,
          catatan TEXT DEFAULT '',
          bayar TEXT NOT NULL,
          items_json TEXT NOT NULL,
          totals_json TEXT NOT NULL,
          status TEXT NOT NULL,
          stage TEXT DEFAULT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT DEFAULT NULL,
          deleted_by TEXT DEFAULT NULL,
          unread_admin INTEGER NOT NULL DEFAULT 0,
          unread_customer INTEGER NOT NULL DEFAULT 0,
          history_json TEXT NOT NULL,
          extra_json TEXT DEFAULT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_orders_wa_norm ON orders(wa_norm);
        CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
        CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY,
          kode TEXT NOT NULL REFERENCES orders(kode) ON DELETE RESTRICT,
          from_role TEXT NOT NULL CHECK(from_role IN ('admin', 'customer', 'system')),
          text TEXT NOT NULL,
          at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_messages_kode_at ON messages(kode, at);

        CREATE TABLE IF NOT EXISTS order_tokens (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kode TEXT NOT NULL REFERENCES orders(kode) ON DELETE RESTRICT,
          token_hash TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_order_tokens_kode ON order_tokens(kode);

        CREATE TABLE IF NOT EXISTS admins (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS admin_sessions (
          id_hash TEXT PRIMARY KEY,
          admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `)
    },
  },
  {
    version: 2,
    async up(db) {
      await db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_created_at_status ON orders(created_at, status);
      `)
    },
  },
  {
    version: 3,
    async up(db) {
      await db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_updated_at ON orders(updated_at);
        CREATE INDEX IF NOT EXISTS idx_messages_at ON messages(at);

        CREATE TABLE IF NOT EXISTS rate_limits (
          key TEXT PRIMARY KEY,
          window_start INTEGER NOT NULL,
          count INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor TEXT NOT NULL,
          action TEXT NOT NULL,
          target TEXT DEFAULT '',
          detail_json TEXT DEFAULT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);
      `)
    },
  },
]

const PG_MIGRATIONS = [
  {
    version: 1,
    async up(db) {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS orders (
          kode TEXT PRIMARY KEY,
          nama TEXT NOT NULL,
          wa TEXT NOT NULL,
          wa_norm TEXT NOT NULL,
          label TEXT DEFAULT '',
          tanggal TEXT NOT NULL,
          jam TEXT NOT NULL,
          alamat TEXT NOT NULL,
          catatan TEXT DEFAULT '',
          bayar TEXT NOT NULL,
          items_json TEXT NOT NULL,
          totals_json TEXT NOT NULL,
          status TEXT NOT NULL,
          stage TEXT DEFAULT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT DEFAULT NULL,
          deleted_by TEXT DEFAULT NULL,
          unread_admin INTEGER NOT NULL DEFAULT 0,
          unread_customer INTEGER NOT NULL DEFAULT 0,
          history_json TEXT NOT NULL,
          extra_json TEXT DEFAULT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_orders_wa_norm ON orders(wa_norm);
        CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
        CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY,
          kode TEXT NOT NULL REFERENCES orders(kode) ON DELETE RESTRICT,
          from_role TEXT NOT NULL CHECK(from_role IN ('admin', 'customer', 'system')),
          text TEXT NOT NULL,
          at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_messages_kode_at ON messages(kode, at);

        CREATE TABLE IF NOT EXISTS order_tokens (
          id BIGSERIAL PRIMARY KEY,
          kode TEXT NOT NULL REFERENCES orders(kode) ON DELETE RESTRICT,
          token_hash TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_order_tokens_kode ON order_tokens(kode);

        CREATE TABLE IF NOT EXISTS admins (
          id BIGSERIAL PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS admin_sessions (
          id_hash TEXT PRIMARY KEY,
          admin_id BIGINT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `)
    },
  },
  {
    version: 2,
    async up(db) {
      await db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_created_at_status ON orders(created_at, status);
      `)
    },
  },
  {
    version: 3,
    async up(db) {
      await db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_updated_at ON orders(updated_at);
        CREATE INDEX IF NOT EXISTS idx_messages_at ON messages(at);

        CREATE TABLE IF NOT EXISTS rate_limits (
          key TEXT PRIMARY KEY,
          window_start BIGINT NOT NULL,
          count INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_log (
          id BIGSERIAL PRIMARY KEY,
          actor TEXT NOT NULL,
          action TEXT NOT NULL,
          target TEXT DEFAULT '',
          detail_json TEXT DEFAULT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);
      `)
    },
  },
]

export function convertSqlitePlaceholdersToPg(sql) {
  let out = ''
  let idx = 0
  let inSingle = false
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (ch === "'") {
      out += ch
      if (inSingle && sql[i + 1] === "'") {
        out += "'"
        i++
      } else {
        inSingle = !inSingle
      }
    } else if (ch === '?' && !inSingle) {
      idx++
      out += `$${idx}`
    } else {
      out += ch
    }
  }
  return out
}

export function buildPgPoolConfig(rawUrl, isVercel = false) {
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw configError('Format DATABASE_URL PostgreSQL/Supabase tidak valid. Pastikan diawali postgresql:// atau postgres://.')
  }

  const sslmode = (parsed.searchParams.get('sslmode') || '').toLowerCase()
  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname.toLowerCase())

  // Bersihkan parameter khusus yang bisa bentrok dengan opsi ssl `pg`
  parsed.searchParams.delete('sslmode')
  parsed.searchParams.delete('pgbouncer')
  parsed.searchParams.delete('uselibpqcompat')

  const ssl = isLocalHost || sslmode === 'disable' ? false : { rejectUnauthorized: false }

  return {
    connectionString: parsed.toString(),
    ssl,
    max: isVercel ? 5 : 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  }
}

function wrapPgExecutor(execObj) {
  return {
    async get(sql, ...args) {
      const res = await execObj.query(convertSqlitePlaceholdersToPg(sql), normalizeParams(args))
      return res.rows[0] ?? null
    },
    async all(sql, ...args) {
      const res = await execObj.query(convertSqlitePlaceholdersToPg(sql), normalizeParams(args))
      return res.rows
    },
    async run(sql, ...args) {
      const res = await execObj.query(convertSqlitePlaceholdersToPg(sql), normalizeParams(args))
      return {
        changes: Number(res.rowCount ?? 0),
        lastInsertRowid: res.rows?.[0]?.id !== undefined ? Number(res.rows[0].id) : null,
      }
    },
  }
}

function createPostgresClient(rawUrl, { isVercel = false } = {}) {
  const poolConfig = buildPgPoolConfig(rawUrl, isVercel)
  const pool = new Pool(poolConfig)
  const base = wrapPgExecutor(pool)

  return {
    client: pool,
    url: poolConfig.connectionString,
    dialect: 'postgres',
    isEphemeral: false,
    ...base,
    async exec(sql) {
      await pool.query(sql)
    },
    async transaction(fn) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await fn(wrapPgExecutor(client))
        await client.query('COMMIT')
        return result
      } catch (err) {
        try {
          await client.query('ROLLBACK')
        } catch {
          // abaikan error rollback jika koneksi sudah tertutup
        }
        throw err
      } finally {
        client.release()
      }
    },
    close() {
      return pool.end()
    },
  }
}

function normalizeParams(args) {
  if (args.length === 1 && Array.isArray(args[0])) return args[0]
  return args
}

function normalizeUrl(rawUrl) {
  if (!rawUrl || rawUrl === ':memory:') return ':memory:'
  if (/^(libsql|https?|wss?|file):/i.test(rawUrl)) return rawUrl
  const abs = path.resolve(rawUrl)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  return `file:${abs.replace(/\\/g, '/')}`
}

function wrapExecutor(execObj) {
  return {
    async get(sql, ...args) {
      const res = await execObj.execute({ sql, args: normalizeParams(args) })
      return res.rows[0] ?? null
    },
    async all(sql, ...args) {
      const res = await execObj.execute({ sql, args: normalizeParams(args) })
      return res.rows
    },
    async run(sql, ...args) {
      const res = await execObj.execute({ sql, args: normalizeParams(args) })
      return {
        changes: Number(res.rowsAffected ?? 0),
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null,
      }
    },
  }
}

function cleanEnvValue(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim().replace(/^(['"])(.*)\1$/, '$2').trim()
  return trimmed || undefined
}

function configError(message) {
  const err = new Error(message)
  err.isConfigError = true
  return err
}

export function createDatabaseClient(options = {}) {
  const isVercel = Boolean(options.isVercel ?? process.env.VERCEL)
  const envPgUrl =
    cleanEnvValue(process.env.DATABASE_URL) ??
    cleanEnvValue(process.env.POSTGRES_URL) ??
    cleanEnvValue(process.env.POSTGRES_PRISMA_URL) ??
    cleanEnvValue(process.env.SUPABASE_DB_URL)

  if (options.url && /^postgres(ql)?:\/\//i.test(options.url)) {
    return createPostgresClient(options.url, { isVercel })
  }

  if (!options.url && envPgUrl) {
    if (!/^postgres(ql)?:\/\//i.test(envPgUrl)) {
      throw configError('DATABASE_URL harus berupa Connection String PostgreSQL/Supabase (diawali postgresql:// atau postgres://).')
    }
    return createPostgresClient(envPgUrl, { isVercel })
  }

  const envUrl = cleanEnvValue(process.env.TURSO_DATABASE_URL) ?? cleanEnvValue(process.env.LIBSQL_URL)
  const envDbPath = cleanEnvValue(process.env.DB_PATH)
  let isEphemeral = Boolean(options.isEphemeral)
  let rawUrl = options.url ?? envUrl ?? envDbPath ?? 'file:data/ricebox.db'

  if (isVercel && !options.url) {
    if (!envUrl) {
      isEphemeral = true
      rawUrl = path.join(os.tmpdir(), 'ricebox.db')
      console.warn(`[db] DATABASE_URL / TURSO_DATABASE_URL belum disetel di Vercel; menggunakan database sementara ${rawUrl}.`)
    } else if (!/^(libsql|https?|wss?):\/\//i.test(envUrl)) {
      throw configError('TURSO_DATABASE_URL di Vercel harus berupa URL Turso (libsql://... atau https://...), bukan file lokal.')
    }
  }

  const url = normalizeUrl(rawUrl)
  if (url.startsWith('file:')) {
    const filePath = url.slice(5)
    if (filePath && filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true })
    }
  }

  const authToken = isEphemeral
    ? undefined
    : (options.authToken ?? cleanEnvValue(process.env.TURSO_AUTH_TOKEN) ?? cleanEnvValue(process.env.LIBSQL_AUTH_TOKEN))
  if (isVercel && !options.url && !isEphemeral) {
    if (!authToken) {
      throw configError('TURSO_AUTH_TOKEN belum disetel di Environment Variables Vercel.')
    }
    if (/^(libsql|https?|wss?):\/\//i.test(authToken)) {
      throw configError('TURSO_AUTH_TOKEN tertukar dengan URL database (libsql://...). Isi dengan Auth Token dari Turso.')
    }
  }

  const client = createClient(authToken ? { url, authToken } : { url })
  const base = wrapExecutor(client)

  return {
    client,
    url,
    dialect: 'sqlite',
    isEphemeral,
    ...base,
    async exec(sql) {
      await client.executeMultiple(sql)
    },
    async batch(statements) {
      return client.batch(statements, 'write')
    },
    async transaction(fn) {
      const tx = await client.transaction('write')
      try {
        const result = await fn(wrapExecutor(tx))
        await tx.commit()
        return result
      } catch (err) {
        try {
          await tx.rollback()
        } catch {
          // abaikan error rollback jika transaksi sudah tertutup
        }
        throw err
      } finally {
        tx.close()
      }
    },
    close() {
      client.close()
    },
  }
}

export async function ensureSchema(db) {
  if (db.dialect !== 'postgres' && db.url !== ':memory:') {
    try {
      await db.exec('PRAGMA foreign_keys = ON;')
    } catch {
      // beberapa mode remote tidak memerlukan pragma ini
    }
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)

  const row = await db.get('SELECT MAX(version) AS v FROM schema_version')
  const currentVersion = Number(row?.v || 0)
  const migrations = db.dialect === 'postgres' ? PG_MIGRATIONS : MIGRATIONS

  for (const m of migrations) {
    if (m.version > currentVersion) {
      await m.up(db)
      await db.run(
        'INSERT INTO schema_version (version, applied_at) VALUES (?, ?) ON CONFLICT (version) DO NOTHING',
        m.version,
        new Date().toISOString()
      )
    }
  }
}

export async function openDatabase(dbPathOrOptions) {
  const opts = typeof dbPathOrOptions === 'string' ? { url: dbPathOrOptions } : (dbPathOrOptions || {})
  const db = createDatabaseClient(opts)
  await ensureSchema(db)
  return db
}
