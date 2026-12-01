/**
 * Storage for `.specsight/` files: all paths are relative to the root and guarded so they cannot escape it.
 * Atomic writes (temp file + rename), the previous version is backed up to `.history/`, version = content hash.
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
/** top-level folder for images (served via /api/assets); not part of the file tree */
export const ASSETS_DIR = 'assets'
const ASSET_RE = /^[\w-][\w.-]*\.(png|jpe?g|gif|webp|svg|avif)$/i

export type WriteResult = { version: string } | { conflict: { content: string | null; version: string | null } }

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'

function stamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`
}

export function createFileStore(root: string) {
  const realRoot = () => realpathSync(root)
  /** last known content per path: used to recognize our own writes & back up external changes */
  const known = new Map<string, string>()

  const version = (content: string | Buffer) => createHash('sha1').update(content).digest('hex').slice(0, 12)

  function resolve(rel: string): string {
    if (typeof rel !== 'string' || !rel || rel.includes('\0') || isAbsolute(rel) || /^[\\/]|^[a-z]:/i.test(rel) || rel.includes('\\')) {
      throw new PathError(`Invalid path: "${rel}"`)
    }
    const segs = rel.split('/')
    if (segs.some((s) => !s || s === '.' || s === '..' || s.startsWith('.'))) throw new PathError(`Invalid path: "${rel}"`)
    // files there would be hidden from the tree and mixed with images
    if (segs[0] === ASSETS_DIR) throw new PathError(`"${ASSETS_DIR}" is reserved for images at the top level of .specsight/; choose another name.`)
    const abs = join(root, ...segs)
    // a symlink in an existing path must not lead outside the root
    let probe = abs
    while (!existsSync(probe) && probe !== root) probe = dirname(probe)
    const real = realpathSync(probe), base = realRoot()
    if (real !== base && !real.startsWith(base + sep)) throw new PathError(`Path escapes the .specsight folder: "${rel}"`)
    return abs
  }

  async function readText(rel: string): Promise<string | null> {
    try { return await readFile(resolve(rel), 'utf8') } catch (e) { if (isMissing(e)) return null; throw e }
  }

  async function read(rel: string): Promise<{ content: string; version: string }> {
    const content = await readText(rel)
    if (content === null) throw new NotFound(`File not found: ${rel}`)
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

  /** writes to the same path run sequentially (two tabs / simultaneous autosaves) */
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
      // re-check right before writing: an external writer (Claude) may have written during the backup
      const now = await readText(rel)
      if (now !== cur) return { conflict: { content: now, version: now === null ? null : version(now) } }
      // recorded before the rename so the watcher immediately recognizes it as our own write
      known.set(rel, content)
      await atomicWrite(abs, content)
      return { version: version(content) }
    })
  }

  async function tree(): Promise<TreeEntry[]> {
    const out: TreeEntry[] = []
    const walk = async (dirRel: string) => {
      const abs = dirRel ? resolve(dirRel) : root
      const entries = (await readdir(abs, { withFileTypes: true })).filter((e) => !e.name.startsWith('.') && !e.name.includes(TMP_MARK) && !(dirRel === '' && e.name === ASSETS_DIR))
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

  /** returns whether a folder was removed (the watcher reports folders itself, files are reported by the API) */
  async function remove(rel: string): Promise<{ folder: boolean }> {
    const abs = resolve(rel)
    const info = await stat(abs).catch((e) => { if (isMissing(e)) throw new NotFound(`Not found: ${rel}`); throw e })
    await rm(abs, { recursive: true })
    forget(rel)
    return { folder: info.isDirectory() }
  }

  async function move(from: string, to: string): Promise<{ rewritten: string[] }> {
    const src = resolve(from), dst = resolve(to)
    if (to === from || to.startsWith(from + '/')) throw new PathError('A folder cannot be moved into itself.')
    if (!existsSync(src)) throw new NotFound(`Not found: ${from}`)
    if (existsSync(dst)) throw new ExistsError(`"${to}" already exists.`)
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
    if (!ASSET_RE.test(name)) throw new PathError(`Invalid image name: "${name}"`)
    return join(root, ASSETS_DIR, name)
  }
  async function putAsset(name: string, data: Buffer) { await atomicWrite(assetPath(name), data) }
  async function readAsset(name: string): Promise<Buffer> {
    try { return await readFile(assetPath(name)) } catch (e) { if (isMissing(e)) throw new NotFound(`Image not found: ${name}`); throw e }
  }

  return { root, known, version, resolve, read, readText, write, backup, tree, mkdir: mkdirRel, remove, move, putAsset, readAsset }
}

export type FileStore = ReturnType<typeof createFileStore>
