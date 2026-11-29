import { openDatabase } from '../server/db.js'
import { seedInitialAdmin } from '../server/auth.js'
import { createApp } from '../server/app.js'

let appPromise = null

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const db = await openDatabase()
      await seedInitialAdmin(db)
      return createApp(db)
    })().catch((err) => {
      appPromise = null
      throw err
    })
  }
  return appPromise
}

export default async function handler(req, res) {
  try {
    const app = await getApp()
    return app(req, res)
  } catch (err) {
    console.error('[vercel-init-error]', err)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: 'Gagal menginisialisasi server.' }))
  }
}
