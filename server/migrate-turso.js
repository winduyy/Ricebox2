import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { createDatabaseClient, openDatabase } from './db.js'

const LOCAL_DB_PATH = process.env.LOCAL_DB_PATH || path.resolve(process.cwd(), 'data/ricebox.db')
const TARGET_URL = process.env.TURSO_DATABASE_URL
const TARGET_TOKEN = process.env.TURSO_AUTH_TOKEN

if (!TARGET_URL || TARGET_URL.startsWith('file:')) {
  console.error('Error: TURSO_DATABASE_URL harus disetel ke URL Turso (mis. libsql://...) di .env.')
  process.exit(1)
}

if (!fs.existsSync(LOCAL_DB_PATH)) {
  console.error(`Error: File SQLite lokal tidak ditemukan di ${LOCAL_DB_PATH}`)
  process.exit(1)
}

const source = createDatabaseClient({ url: LOCAL_DB_PATH })
const target = await openDatabase({ url: TARGET_URL, authToken: TARGET_TOKEN })

async function copyTable(name, selectSql, insertSql, mapRow) {
  let rows = []
  try {
    rows = await source.all(selectSql)
  } catch {
    console.log(`[skip] Tabel ${name} tidak ada di database lokal.`)
    return { total: 0, inserted: 0 }
  }

  let inserted = 0
  for (const row of rows) {
    const res = await target.run(insertSql, ...mapRow(row))
    if (res.changes > 0) inserted++
  }
  console.log(`[ok] ${name}: ${inserted} ditambahkan, ${rows.length - inserted} dilewati (sudah ada).`)
  return { total: rows.length, inserted }
}

try {
  console.log(`Memigrasikan data dari ${LOCAL_DB_PATH} ke ${TARGET_URL}...`)

  await copyTable(
    'admins',
    'SELECT username, password_hash, created_at FROM admins',
    'INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING',
    (r) => [r.username, r.password_hash, r.created_at]
  )

  await copyTable(
    'orders',
    'SELECT * FROM orders',
    `INSERT INTO orders (
      kode, nama, wa, wa_norm, label, tanggal, jam, alamat, catatan, bayar,
      items_json, totals_json, status, stage, created_at, updated_at,
      deleted_at, deleted_by, unread_admin, unread_customer, history_json, extra_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(kode) DO NOTHING`,
    (r) => [
      r.kode, r.nama, r.wa, r.wa_norm, r.label || '', r.tanggal, r.jam, r.alamat, r.catatan || '', r.bayar,
      r.items_json, r.totals_json, r.status, r.stage ?? null, r.created_at, r.updated_at,
      r.deleted_at ?? null, r.deleted_by ?? null, Number(r.unread_admin || 0), Number(r.unread_customer || 0),
      r.history_json, r.extra_json ?? null,
    ]
  )

  await copyTable(
    'messages',
    'SELECT id, kode, from_role, text, at FROM messages',
    'INSERT INTO messages (id, kode, from_role, text, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
    (r) => [r.id, r.kode, r.from_role, r.text, r.at]
  )

  await copyTable(
    'order_tokens',
    'SELECT kode, token_hash, created_at FROM order_tokens',
    `INSERT INTO order_tokens (kode, token_hash, created_at)
     SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM order_tokens WHERE kode = ? AND token_hash = ?)`,
    (r) => [r.kode, r.token_hash, r.created_at, r.kode, r.token_hash]
  )

  console.log('Migrasi selesai.')
} catch (err) {
  console.error('Migrasi gagal:', err)
  process.exit(1)
} finally {
  source.close()
  target.close()
}
