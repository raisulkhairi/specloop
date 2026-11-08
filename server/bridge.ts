import type { Express, Request, Response } from 'express'

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
/** Hanya localhost: host header & (jika ada) origin harus lokal. */
export function isLocalRequest(req: Request) {
  const origin = req.headers.origin
  return LOCAL.test(req.headers.host ?? '') && (!origin || LOCAL.test(safeHost(origin)))
}
const safeHost = (o: string) => { try { return new URL(o).host } catch { return '' } }

type Pending = { resolve: (r: { ok: boolean; content: string }) => void; timer: ReturnType<typeof setTimeout> }
const pending = new Map<string, Pending>()
let browser: Response | null = null // satu browser aktif (terminal yang terbuka)
let seq = 0

/**
 * Jembatan claude (terminal) → kanvas di browser.
 *  GET  /api/bridge         SSE: browser menerima permintaan tool
 *  POST /api/bridge/result  browser mengirim hasil eksekusi
 *  POST /api/canvas/tool    dipanggil MCP server milik claude; menunggu hasil dari browser
 */
export function attachBridge(app: Express) {
  app.get('/api/bridge', (req, res) => {
    if (!isLocalRequest(req)) { res.status(403).end(); return }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    res.write(': connected\n\n')
    browser?.end() // tab terbaru menang
    browser = res
    const ping = setInterval(() => res.write(': ping\n\n'), 20000)
    res.on('close', () => { clearInterval(ping); if (browser === res) browser = null })
  })

  app.post('/api/bridge/result', (req, res) => {
    if (!isLocalRequest(req)) { res.status(403).end(); return }
    const { id, ok, content } = req.body ?? {}
    const p = pending.get(id)
    if (p) { clearTimeout(p.timer); pending.delete(id); p.resolve({ ok: Boolean(ok), content: String(content ?? '') }) }
    res.json({ ok: true })
  })

  app.post('/api/canvas/tool', async (req, res) => {
    if (!isLocalRequest(req)) { res.status(403).end(); return }
    const { name, input } = req.body ?? {}
    if (typeof name !== 'string') { res.status(400).json({ ok: false, content: 'name wajib diisi' }); return }
    if (!browser) { res.json({ ok: false, content: 'Editor Syntext tidak terhubung. Buka terminal dari dalam editor di browser.' }); return }
    const id = `r${++seq}`
    const result = await new Promise<{ ok: boolean; content: string }>((resolve) => {
      const timer = setTimeout(() => { pending.delete(id); resolve({ ok: false, content: 'Timeout: browser tidak merespons dalam 30 detik.' }) }, 30000)
      pending.set(id, { resolve, timer })
      browser!.write(`data: ${JSON.stringify({ id, name, input: input ?? {} })}\n\n`)
    })
    res.json(result)
  })
}
