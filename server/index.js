import 'dotenv/config'
import { openDatabase } from './db.js'
import { seedInitialAdmin } from './auth.js'
import { createApp } from './app.js'

const PORT = Number(process.env.PORT || 3001)

const db = await openDatabase()
await seedInitialAdmin(db)

const app = createApp(db)

const server = app.listen(PORT, () => {
  console.log(`[server] Nyam Box berjalan di http://localhost:${PORT} (${process.env.NODE_ENV || 'development'})`)
})

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
