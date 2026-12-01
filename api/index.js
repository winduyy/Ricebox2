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

function formatInitError(err) {
  if (err?.isConfigError && err.message) {
    return err.message
  }
  const code = typeof err?.code === 'string' ? err.code : ''
  const msg = String(err?.message || '')
  if (/401|403|unauthorized|forbidden|jwt|token/i.test(msg)) {
    return 'Autentikasi database Turso ditolak. Periksa TURSO_AUTH_TOKEN di Environment Variables Vercel lalu Redeploy.'
  }
  if (/URL_INVALID|ENOTFOUND|ECONNREFUSED|fetch failed|HRANA|SERVER_ERROR|SQLITE/i.test(`${code} ${msg}`)) {
    const suffix = code ? ` (${code})` : ''
    return `Gagal terhubung ke database Turso${suffix}. Periksa TURSO_DATABASE_URL dan TURSO_AUTH_TOKEN di Environment Variables Vercel lalu Redeploy.`
  }
  return 'Gagal menginisialisasi server. Periksa logs Vercel dan Environment Variables (TURSO_DATABASE_URL, TURSO_AUTH_TOKEN).'
}

export default async function handler(req, res) {
  try {
    const app = await getApp()
    return app(req, res)
  } catch (err) {
    console.error('[vercel-init-error]', err)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: formatInitError(err) }))
  }
}
