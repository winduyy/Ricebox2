import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

const MIGRATIONS = [
  {
    version: 1,
    up(db) {
      db.exec(`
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
    up(db) {
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_created_at_status ON orders(created_at, status);
      `)
    },
  },
]

export function openDatabase(dbPath = process.env.DB_PATH || './data/ricebox.db') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }

  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)

  const row = db.prepare('SELECT MAX(version) AS v FROM schema_version').get()
  const currentVersion = row?.v || 0

  for (const m of MIGRATIONS) {
    if (m.version > currentVersion) {
      db.transaction(() => {
        m.up(db)
        db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(
          m.version,
          new Date().toISOString()
        )
      })()
    }
  }

  return db
}

export async function backupDatabase(db, backupDir = './data/backups') {
  fs.mkdirSync(backupDir, { recursive: true })
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
  const target = path.join(backupDir, `ricebox-${stamp}.db`)

  await db.backup(target)

  // Simpan hanya 14 backup terbaru
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('ricebox-') && f.endsWith('.db'))
    .sort()
    .reverse()

  for (const old of files.slice(14)) {
    try {
      fs.unlinkSync(path.join(backupDir, old))
    } catch {
      // abaikan jika gagal hapus file lama
    }
  }

  return target
}
