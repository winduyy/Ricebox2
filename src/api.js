/**
 * Wrapper fetch untuk komunikasi dengan backend Express (/api/*).
 * Menyediakan timeout, kredensial same-origin (cookie sesi admin), dan pesan error yang rapi.
 */
const DEFAULT_TIMEOUT_MS = 12_000

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

export async function apiRequest(url, options = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, headers = {}, body, ...rest } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  const finalHeaders = { ...headers }
  let finalBody = body
  if (body !== undefined && typeof body !== 'string') {
    finalHeaders['Content-Type'] = 'application/json'
    finalBody = JSON.stringify(body)
  }

  try {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: finalHeaders,
      body: finalBody,
      signal: controller.signal,
      ...rest,
    })

    const isJson = res.headers.get('content-type')?.includes('application/json')
    const data = isJson ? await res.json().catch(() => null) : null

    if (!res.ok) {
      throw new ApiError(
        data?.error || `Permintaan gagal (${res.status})`,
        res.status,
        data
      )
    }

    return data
  } catch (err) {
    if (err instanceof ApiError) throw err
    if (err.name === 'AbortError') {
      throw new ApiError('Koneksi timeout, coba lagi.', 0)
    }
    throw new ApiError('Koneksi terputus, mencoba lagi…', 0)
  } finally {
    clearTimeout(timer)
  }
}

export const api = {
  get: (url, opts) => apiRequest(url, { method: 'GET', ...opts }),
  post: (url, body, opts) => apiRequest(url, { method: 'POST', body, ...opts }),
}
