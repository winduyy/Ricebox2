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
  if (code === '28P01' || /password authentication failed|tenant or user not found/i.test(msg)) {
    return 'Autentikasi database Supabase/PostgreSQL gagal. Periksa password dan Connection String pada DATABASE_URL di Environment Variables Vercel lalu Redeploy.'
  }
  if (/401|403|unauthorized|forbidden|jwt|token/i.test(msg)) {
    return 'Autentikasi database ditolak. Periksa token / password database di Environment Variables Vercel lalu Redeploy.'
  }
  if (/URL_INVALID|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|fetch failed|HRANA|SERVER_ERROR|SQLITE|SELF_SIGNED_CERT|3D000|28000/i.test(`${code} ${msg}`)) {
    const suffix = code ? ` (${code})` : ''
    return `Gagal terhubung ke database${suffix}. Periksa DATABASE_URL (Supabase) atau TURSO_DATABASE_URL di Environment Variables Vercel lalu Redeploy.`
  }
  return 'Gagal menginisialisasi server. Periksa logs Vercel dan Environment Variables (DATABASE_URL untuk Supabase).'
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
