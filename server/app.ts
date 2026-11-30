/** API HTTP untuk folder `.specsight/`: pohon file, isi file (versi + 409), operasi Explorer, gambar, dan SSE. */
import express, { type NextFunction, type Request, type Response } from 'express'
import type { FileEvent } from '../shared/fileApi.ts'
import type { FileStore } from './files.ts'
import { isLocalRequest } from './local.ts'

export type ServerInfo = { dir: string; project: string; version: string }

const pathParam = (req: Request) => (typeof req.query.path === 'string' ? req.query.path : '')

export function createApp({ store, info }: { store: FileStore; info: ServerInfo }) {
  const app = express()
  const clients = new Set<Response>()
  const emit = (e: FileEvent) => { for (const c of clients) c.write(`data: ${JSON.stringify(e)}\n\n`) }

  app.use('/api', (req, res, next) => { if (isLocalRequest(req)) next(); else res.status(403).json({ error: 'Hanya bisa diakses dari localhost.' }) })

  app.get('/api/info', (_req, res) => { res.json(info) })
  app.get('/api/tree', async (_req, res) => { res.json(await store.tree()) })

  app.get('/api/file', async (req, res) => { res.json(await store.read(pathParam(req))) })
  app.put('/api/file', express.json({ limit: '10mb' }), async (req, res) => {
    const { content, baseVersion } = (req.body ?? {}) as { content?: unknown; baseVersion?: unknown }
    if (typeof content !== 'string' || (baseVersion !== null && typeof baseVersion !== 'string')) {
      res.status(400).json({ error: 'Body harus { content: string, baseVersion: string | null }.' })
      return
    }
    const r = await store.write(pathParam(req), content, baseVersion)
    if ('conflict' in r) res.status(409).json(r.conflict)
    else res.json(r)
  })
  app.delete('/api/file', async (req, res) => { await store.remove(pathParam(req)); res.status(204).end() })

  app.post('/api/folder', express.json(), async (req, res) => {
    await store.mkdir(String(req.body?.path ?? ''))
    res.status(201).end()
  })
  app.post('/api/move', express.json(), async (req, res) => {
    const from = String(req.body?.from ?? ''), to = String(req.body?.to ?? '')
    const r = await store.move(from, to)
    emit({ type: 'renamed', from, to, rewritten: r.rewritten })
    res.json(r)
  })

  app.get('/api/assets/:name', async (req, res) => {
    const data = await store.readAsset(req.params.name)
    res.type(req.params.name)
    // svg dari folder project tidak boleh menjalankan skrip
    res.set({ 'Cache-Control': 'max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" })
    res.send(data)
  })
  app.put('/api/assets/:name', express.raw({ type: () => true, limit: '20mb' }), async (req, res) => {
    await store.putAsset(req.params.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0))
    res.status(201).end()
  })

  app.get('/api/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    res.write(': connected\n\n')
    clients.add(res)
    const ping = setInterval(() => res.write(': ping\n\n'), 20000)
    req.on('close', () => { clearInterval(ping); clients.delete(res) })
  })

  app.use('/api', (err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status ?? 500
    if (status === 500) console.error('[api]', err)
    res.status(status).json({ error: status === 500 ? 'Terjadi kesalahan di server.' : err.message })
  })

  return { app, emit }
}
