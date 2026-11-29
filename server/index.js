import 'dotenv/config'
import path from 'node:path'
import { openDatabase, backupDatabase } from './db.js'
import { seedInitialAdmin } from './auth.js'
import { createApp } from './app.js'

const PORT = Number(process.env.PORT || 3001)
const DB_PATH = process.env.DB_PATH || './data/ricebox.db'

const db = openDatabase(DB_PATH)
seedInitialAdmin(db)

const app = createApp(db)

// Cadangan otomatis setiap 6 jam
const backupDir = path.join(path.dirname(DB_PATH), 'backups')
const SIX_HOURS = 6 * 60 * 60 * 1000
const runBackup = () => {
  backupDatabase(db, backupDir)
    .then((file) => console.log(`[backup] Database dicadangkan ke ${file}`))
    .catch((err) => console.error('[backup] Gagal mencadangkan database:', err.message))
}
const backupTimer = setInterval(runBackup, SIX_HOURS)
backupTimer.unref()

const server = app.listen(PORT, () => {
  console.log(`[server] Nyam Box berjalan di http://localhost:${PORT} (${process.env.NODE_ENV || 'development'})`)
})

function shutdown() {
  clearInterval(backupTimer)
  app.locals.sse?.closeAll()
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
