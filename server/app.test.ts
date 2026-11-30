import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFileStore } from './files.ts'
import { createApp } from './app.ts'
import { watchDir } from './watch.ts'
import type { FileEvent } from '../shared/fileApi.ts'

let root: string, url: string, server: Server, stopWatch: () => void
beforeEach(async () => {
  root = join(await mkdtemp(join(tmpdir(), 'specsight-app-')), '.specsight')
  await mkdir(root)
  const store = createFileStore(root)
  const { app, emit } = createApp({ store, info: { dir: root, project: 'demo', version: '0.0.0' } })
  stopWatch = await watchDir(store, emit)
  server = await new Promise<Server>((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)) })
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  stopWatch()
  await new Promise((ok) => { server.closeAllConnections(); server.close(ok) })
  await rm(join(root, '..'), { recursive: true, force: true })
})

const put = (path: string, content: string, baseVersion: string | null) =>
  fetch(`${url}/api/file?path=${encodeURIComponent(path)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content, baseVersion }) })
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/** Pembaca SSE sederhana: kumpulkan event ke array. */
async function listen() {
  const events: FileEvent[] = []
  const ctrl = new AbortController()
  const res = await fetch(`${url}/api/events`, { signal: ctrl.signal })
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) return
        buf += dec.decode(value, { stream: true })
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2)
          const data = chunk.split('\n').find((l) => l.startsWith('data: '))
          if (data) events.push(JSON.parse(data.slice(6)))
        }
      }
    } catch { /* dibatalkan */ }
  })()
  return { events, close: () => ctrl.abort() }
}

/** GET dengan header Host/Origin bebas (fetch tidak mengizinkan mengubah Host). */
const rawGet = (path: string, headers: Record<string, string>) => new Promise<number>((ok, fail) => {
  const u = new URL(url + path)
  request({ host: u.hostname, port: u.port, path: u.pathname, headers }, (res) => { res.resume(); ok(res.statusCode!) }).on('error', fail).end()
})

describe('API file', () => {
  it('info', async () => {
    expect(await (await fetch(`${url}/api/info`)).json()).toEqual({ dir: root, project: 'demo', version: '0.0.0' })
  })
  it('PUT lalu GET; PUT basi → 409 berisi isi terbaru', async () => {
    const r1 = await put('a.md', 'satu', null)
    expect(r1.status).toBe(200)
    const { version } = await r1.json() as { version: string }
    expect(await (await fetch(`${url}/api/file?path=a.md`)).json()).toEqual({ content: 'satu', version })
    await put('a.md', 'dua', version)
    const r3 = await put('a.md', 'tiga', version)
    expect(r3.status).toBe(409)
    expect(await r3.json()).toMatchObject({ content: 'dua' })
  })
  it('GET file yang tidak ada → 404', async () => {
    expect((await fetch(`${url}/api/file?path=tidak.md`)).status).toBe(404)
  })
  it('host atau origin non-lokal → 403', async () => {
    expect(await rawGet('/api/tree', { host: 'evil.com' })).toBe(403)
    expect(await rawGet('/api/tree', { host: `127.0.0.1:${new URL(url).port}`, origin: 'https://evil.com' })).toBe(403)
    expect(await rawGet('/api/tree', { host: `localhost:${new URL(url).port}` })).toBe(200)
  })
  it('path traversal → 400', async () => {
    expect((await fetch(`${url}/api/file?path=${encodeURIComponent('../luar.md')}`)).status).toBe(400)
    expect((await put('../luar.md', 'x', null)).status).toBe(400)
  })
  it('tree, folder, delete', async () => {
    expect((await fetch(`${url}/api/folder`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'flows' }) })).status).toBe(201)
    await put('flows/a.canvas.json', '{}', null)
    const tree = await (await fetch(`${url}/api/tree`)).json() as { path: string }[]
    expect(tree.map((e: { path: string }) => e.path)).toEqual(['flows', 'flows/a.canvas.json'])
    expect((await fetch(`${url}/api/file?path=flows`, { method: 'DELETE' })).status).toBe(204)
    expect(await (await fetch(`${url}/api/tree`)).json()).toEqual([])
  })
})

describe('SSE & watcher', () => {
  it('perubahan dari luar memicu SSE changed + cadangan; tulisan lewat API tidak memicu SSE', async () => {
    const { version } = await (await put('a.md', 'asli', null)).json() as { version: string }
    const sse = await listen()
    await sleep(100)
    await put('a.md', 'lewat api', version)
    await sleep(400)
    expect(sse.events).toEqual([])
    await writeFile(join(root, 'a.md'), 'dari claude')
    await sleep(500)
    sse.close()
    expect(sse.events).toEqual([{ type: 'changed', path: 'a.md', version: expect.any(String) }])
    const hist = join(root, '.history/a.md')
    const backups = await Promise.all((await readdir(hist)).sort().map((f) => readFile(join(hist, f), 'utf8')))
    expect(backups).toEqual(['asli', 'lewat api'])
  })
  it('file baru & dihapus dari luar → added / removed', async () => {
    const sse = await listen()
    await sleep(100)
    await writeFile(join(root, 'b.canvas.json'), '{}')
    await sleep(400)
    await rm(join(root, 'b.canvas.json'))
    await sleep(400)
    sse.close()
    expect(sse.events.map((e) => [e.type, 'path' in e ? e.path : ''])).toEqual([['added', 'b.canvas.json'], ['removed', 'b.canvas.json']])
  })
  it('folder baru berisi file dari luar (mkdir -p lalu tulis) → added untuk keduanya, lalu perubahan file terdeteksi', async () => {
    const sse = await listen()
    await sleep(100)
    await mkdir(join(root, 'flows/auth'), { recursive: true })
    await writeFile(join(root, 'flows/auth/login.canvas.json'), '{}')
    await sleep(500)
    await writeFile(join(root, 'flows/auth/login.canvas.json'), '{"nodes":[]}')
    await sleep(500)
    sse.close()
    const seen = sse.events.map((e) => [e.type, 'path' in e ? e.path : ''])
    expect(seen).toContainEqual(['added', 'flows'])
    expect(seen).toContainEqual(['added', 'flows/auth/login.canvas.json'])
    expect(seen.at(-1)).toEqual(['changed', 'flows/auth/login.canvas.json'])
  })
  it('move memancarkan renamed dengan daftar rewritten', async () => {
    await put('flows/a.canvas.json', '{}', null)
    await put('prd.md', '```embed\ndoc: flows/a.canvas.json\n```\n', null)
    const sse = await listen()
    await sleep(100)
    const r = await fetch(`${url}/api/move`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: 'flows', to: 'alur' }) })
    expect(await r.json()).toEqual({ rewritten: ['prd.md'] })
    await sleep(400)
    sse.close()
    expect(sse.events).toContainEqual({ type: 'renamed', from: 'flows', to: 'alur', rewritten: ['prd.md'] })
  })
})

describe('assets', () => {
  it('PUT lalu GET mengembalikan byte yang sama; nama tak valid → 400', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
    expect((await fetch(`${url}/api/assets/img_x.png`, { method: 'PUT', body: bytes, headers: { 'content-type': 'image/png' } })).status).toBe(201)
    const got = await fetch(`${url}/api/assets/img_x.png`)
    expect(got.headers.get('content-type')).toContain('image/png')
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes)
    expect((await fetch(`${url}/api/assets/evil.exe`, { method: 'PUT', body: bytes })).status).toBe(400)
  })
})
