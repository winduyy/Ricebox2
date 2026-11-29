import crypto from 'node:crypto'

export function createSseHub() {
  const clients = new Set()
  const tickets = new Map() // ticket -> { kodes: string[], expiresAt: number }
  const history = [] // ring buffer { id, event, kode, data }
  let seq = 0

  function createTicket(kodes) {
    const now = Date.now()
    for (const [k, v] of tickets.entries()) {
      if (v.expiresAt <= now) tickets.delete(k)
    }
    const ticket = crypto.randomBytes(24).toString('hex')
    tickets.set(ticket, { kodes: [...new Set(kodes)], expiresAt: now + 60_000 })
    return ticket
  }

  function consumeTicket(ticket) {
    const entry = tickets.get(ticket)
    if (!entry) return null
    tickets.delete(ticket)
    if (entry.expiresAt <= Date.now()) return null
    return entry.kodes
  }

  function formatEvent(id, event, data) {
    return `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  }

  function broadcast(event, kode, data) {
    const id = ++seq
    const item = { id, event, kode, data }
    history.push(item)
    if (history.length > 500) history.shift()

    const payload = formatEvent(id, event, data)
    for (const c of clients) {
      if (c.isAdmin || (kode && c.kodes.has(kode))) {
        try {
          c.res.write(payload)
          if (typeof c.res.flush === 'function') c.res.flush()
        } catch {
          clients.delete(c)
        }
      }
    }
    return id
  }

  function addClient(res, { isAdmin = false, kodes = [], lastEventId = null }) {
    const client = { res, isAdmin, kodes: new Set(kodes) }
    clients.add(client)

    // Replay event yang terlewat jika ada Last-Event-ID
    if (lastEventId) {
      const lastId = Number(lastEventId)
      if (Number.isFinite(lastId)) {
        for (const item of history) {
          if (item.id > lastId && (client.isAdmin || (item.kode && client.kodes.has(item.kode)))) {
            res.write(formatEvent(item.id, item.event, item.data))
          }
        }
      }
    }

    const pingTimer = setInterval(() => {
      try {
        res.write(': ping\n\n')
        if (typeof res.flush === 'function') res.flush()
      } catch {
        clearInterval(pingTimer)
        clients.delete(client)
      }
    }, 25_000)

    res.on('close', () => {
      clearInterval(pingTimer)
      clients.delete(client)
    })

    return client
  }

  function closeAll() {
    for (const c of clients) {
      try {
        c.res.end()
      } catch {
        // ignore
      }
    }
    clients.clear()
  }

  return { createTicket, consumeTicket, broadcast, addClient, closeAll }
}
