import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureDir, listenFree, parseArgs, removeRuntime, writeRuntime } from './boot.ts'

describe('parseArgs', () => {
  it('dir order: --dir, then SPECSIGHT_DIR, then <cwd>/.specsight; relative to cwd', () => {
    expect(parseArgs(['--dir', 'proj/.specsight'], { SPECSIGHT_DIR: '/x' }, '/home/a')).toEqual({ dir: '/home/a/proj/.specsight', port: 8787 })
    expect(parseArgs([], { SPECSIGHT_DIR: 'y/.specsight' }, '/home/a').dir).toBe('/home/a/y/.specsight')
    expect(parseArgs([], {}, '/home/a').dir).toBe('/home/a/.specsight')
    expect(parseArgs(['--dir=/abs/.specsight'], {}, '/home/a').dir).toBe('/abs/.specsight')
  })
  it('port: --port, then PORT, then 8787', () => {
    expect(parseArgs(['--port', '9000'], { PORT: '9100' }, '/').port).toBe(9000)
    expect(parseArgs([], { PORT: '9100' }, '/').port).toBe(9100)
    expect(parseArgs([], {}, '/').port).toBe(8787)
  })
})

describe('ensureDir & runtime', () => {
  let base: string
  afterEach(async () => { await rm(base, { recursive: true, force: true }) })
  it('creates the folder and a .gitignore with exactly two lines', async () => {
    base = await mkdtemp(join(tmpdir(), 'specsight-boot-'))
    const dir = join(base, 'proj/.specsight')
    await ensureDir(dir)
    expect(await readFile(join(dir, '.gitignore'), 'utf8')).toBe('.runtime.json\n.history/\n')
  })
  it('an existing .gitignore is not overwritten', async () => {
    base = await mkdtemp(join(tmpdir(), 'specsight-boot-'))
    await mkdir(join(base, '.specsight'))
    await writeFile(join(base, '.specsight/.gitignore'), 'mine\n')
    await ensureDir(join(base, '.specsight'))
    expect(await readFile(join(base, '.specsight/.gitignore'), 'utf8')).toBe('mine\n')
  })
  it('writeRuntime writes { port, pid, dir }; removeRuntime deletes it', async () => {
    base = await mkdtemp(join(tmpdir(), 'specsight-boot-'))
    await writeRuntime(base, 8790)
    expect(JSON.parse(await readFile(join(base, '.runtime.json'), 'utf8'))).toEqual({ port: 8790, pid: process.pid, dir: base })
    removeRuntime(base)
    expect(existsSync(join(base, '.runtime.json'))).toBe(false)
  })
  it('removeRuntime does not delete a file owned by another server (different pid)', async () => {
    base = await mkdtemp(join(tmpdir(), 'specsight-boot-'))
    await writeFile(join(base, '.runtime.json'), JSON.stringify({ port: 9000, pid: process.pid + 1, dir: base }))
    removeRuntime(base)
    expect(existsSync(join(base, '.runtime.json'))).toBe(true)
  })
})

describe('listenFree', () => {
  const servers: Server[] = []
  afterEach(async () => { await Promise.all(servers.splice(0).map((s) => new Promise((ok) => s.close(ok)))) })
  it('first port busy → start+1', async () => {
    const busy = createServer()
    await new Promise<void>((ok) => busy.listen(0, '127.0.0.1', ok))
    servers.push(busy)
    const start = (busy.address() as { port: number }).port
    const r = await listenFree(createServer(), start)
    servers.push(r.server)
    expect(r.port).toBe(start + 1)
    expect((r.server.address() as { address: string }).address).toBe('127.0.0.1')
  })
})
