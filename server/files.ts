/**
 * Penyimpanan file `.specsight/`: semua path relatif terhadap root dan dijaga agar tidak keluar dari root.
 * Penulisan atomik (file sementara + rename), cadangan versi sebelumnya ke `.history/`, versi = hash isi.
 */
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, sep } from 'node:path'
import { rewriteRefs } from '../shared/refs.ts'
import { displayName, kindOf, type TreeEntry } from '../shared/fileApi.ts'

export class PathError extends Error { status = 400 }
export class NotFound extends Error { status = 404 }
export class ExistsError extends Error { status = 409 }

export const HISTORY_DIR = '.history'
export const HISTORY_LIMIT = 20
export const TMP_MARK = '.specsight-tmp-'
const ASSET_RE = /^[\w-][\w.-]*\.(png|jpe?g|gif|webp|svg|avif)$/i

export type WriteResult = { version: string } | { conflict: { content: string | null; version: string | null } }

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'

function stamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`
}

export function createFileStore(root: string) {
  const realRoot = () => realpathSync(root)
  /** isi terakhir yang diketahui per path: untuk mengenali tulisan sendiri & mencadangkan perubahan dari luar */
  const known = new Map<string, string>()

  const version = (content: string | Buffer) => createHash('sha1').update(content).digest('hex').slice(0, 12)

  function resolve(rel: string): string {
    if (typeof rel !== 'string' || !rel || rel.includes('\0') || isAbsolute(rel) || /^[\\/]|^[a-z]:/i.test(rel) || rel.includes('\\')) {
      throw new PathError(`Path tidak valid: "${rel}"`)
    }
    const segs = rel.split('/')
    if (segs.some((s) => !s || s === '.' || s === '..' || s.startsWith('.'))) throw new PathError(`Path tidak valid: "${rel}"`)
    const abs = join(root, ...segs)
    // symlink di jalur yang sudah ada tidak boleh membawa keluar dari root
    let probe = abs
    while (!existsSync(probe) && probe !== root) probe = dirname(probe)
    const real = realpathSync(probe), base = realRoot()
    if (real !== base && !real.startsWith(base + sep)) throw new PathError(`Path keluar dari folder .specsight: "${rel}"`)
    return abs
  }

  async function readText(rel: string): Promise<string | null> {
    try { return await readFile(resolve(rel), 'utf8') } catch (e) { if (isMissing(e)) return null; throw e }
  }

  async function read(rel: string): Promise<{ content: string; version: string }> {
    const content = await readText(rel)
    if (content === null) throw new NotFound(`File tidak ditemukan: ${rel}`)
    known.set(rel, content)
    return { content, version: version(content) }
  }

  async function backup(rel: string, previous: string): Promise<void> {
    const dir = join(root, HISTORY_DIR, ...rel.split('/'))
    await mkdir(dir, { recursive: true })
    let name = stamp()
    for (let k = 2; existsSync(join(dir, name)); k++) name = `${stamp()}-${k}`
    await writeFile(join(dir, name), previous)
    const all = (await readdir(dir)).sort()
    await Promise.all(all.slice(0, Math.max(0, all.length - HISTORY_LIMIT)).map((f) => rm(join(dir, f), { force: true })))
  }

  async function atomicWrite(abs: string, data: string | Buffer) {
    await mkdir(dirname(abs), { recursive: true })
    const tmp = `${abs}${TMP_MARK}${randomBytes(4).toString('hex')}`
    await writeFile(tmp, data)
    await rename(tmp, abs)
  }

  /** penulisan ke path yang sama dijalankan berurutan (dua tab / autosave bersamaan) */
  const locks = new Map<string, Promise<unknown>>()
  function withLock<T>(rel: string, fn: () => Promise<T>): Promise<T> {
    const prev = locks.get(rel) ?? Promise.resolve()
    const run = prev.then(fn, fn)
    const tail = run.catch(() => undefined)
    locks.set(rel, tail)
    void tail.then(() => { if (locks.get(rel) === tail) locks.delete(rel) })
    return run
  }

  function write(rel: string, content: string, baseVersion: string | null): Promise<WriteResult> {
    const abs = resolve(rel)
    return withLock(rel, async () => {
      const cur = await readText(rel)
      const curVersion = cur === null ? null : version(cur)
      if (curVersion !== baseVersion) return { conflict: { content: cur, version: curVersion } }
      if (cur !== null) await backup(rel, cur)
      // periksa ulang tepat sebelum menulis: penulis dari luar (Claude) bisa masuk selama backup
      const now = await readText(rel)
      if (now !== cur) return { conflict: { content: now, version: now === null ? null : version(now) } }
      // dicatat sebelum rename supaya watcher langsung mengenalinya sebagai tulisan sendiri
      known.set(rel, content)
      await atomicWrite(abs, content)
      return { version: version(content) }
    })
  }

  async function tree(): Promise<TreeEntry[]> {
    const out: TreeEntry[] = []
    const walk = async (dirRel: string) => {
      const abs = dirRel ? resolve(dirRel) : root
      const entries = (await readdir(abs, { withFileTypes: true })).filter((e) => !e.name.startsWith('.') && !e.name.includes(TMP_MARK) && !(dirRel === '' && e.name === 'assets'))
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
      for (const d of entries.filter((e) => e.isDirectory()).sort(byName)) {
        const path = dirRel ? `${dirRel}/${d.name}` : d.name
        out.push({ path, kind: 'folder', name: d.name, mtime: (await stat(join(abs, d.name))).mtimeMs })
        await walk(path)
      }
      for (const f of entries.filter((e) => e.isFile()).sort(byName)) {
        const path = dirRel ? `${dirRel}/${f.name}` : f.name
        const kind = kindOf(f.name)
        if (!kind) continue
        const full = join(abs, f.name)
        const content = await readFile(full)
        out.push({ path, kind, name: displayName(f.name), mtime: (await stat(full)).mtimeMs, version: version(content) })
      }
    }
    await walk('')
    return out
  }

  async function mkdirRel(rel: string) { await mkdir(resolve(rel), { recursive: true }) }

  function forget(rel: string) {
    for (const k of [...known.keys()]) if (k === rel || k.startsWith(rel + '/')) known.delete(k)
  }

  async function remove(rel: string) {
    const abs = resolve(rel)
    if (!existsSync(abs)) throw new NotFound(`Tidak ditemukan: ${rel}`)
    await rm(abs, { recursive: true })
    forget(rel)
  }

  async function move(from: string, to: string): Promise<{ rewritten: string[] }> {
    const src = resolve(from), dst = resolve(to)
    if (to === from || to.startsWith(from + '/')) throw new PathError('Folder tidak bisa dipindah ke dalam dirinya sendiri.')
    if (!existsSync(src)) throw new NotFound(`Tidak ditemukan: ${from}`)
    if (existsSync(dst)) throw new ExistsError(`"${to}" sudah ada.`)
    await mkdir(dirname(dst), { recursive: true })
    await rename(src, dst)
    for (const [k, v] of [...known]) {
      if (k === from || k.startsWith(from + '/')) { known.delete(k); known.set(to + k.slice(from.length), v) }
    }
    const rewritten: string[] = []
    for (const e of await tree()) {
      if (e.kind === 'folder') continue
      const text = await readText(e.path)
      if (text === null) continue
      const next = rewriteRefs(text, from, to)
      if (next === text) continue
      const r = await write(e.path, next, version(text))
      if ('version' in r) rewritten.push(e.path)
    }
    return { rewritten }
  }

  function assetPath(name: string) {
    if (!ASSET_RE.test(name)) throw new PathError(`Nama gambar tidak valid: "${name}"`)
    return join(root, 'assets', name)
  }
  async function putAsset(name: string, data: Buffer) { await atomicWrite(assetPath(name), data) }
  async function readAsset(name: string): Promise<Buffer> {
    try { return await readFile(assetPath(name)) } catch (e) { if (isMissing(e)) throw new NotFound(`Gambar tidak ditemukan: ${name}`); throw e }
  }

  return { root, known, version, resolve, read, readText, write, backup, tree, mkdir: mkdirRel, remove, move, putAsset, readAsset }
}

export type FileStore = ReturnType<typeof createFileStore>
