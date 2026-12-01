/**
 * Watch `.specsight/` and report external changes (Claude, other editors, git) as FileEvents.
 * The server's own writes are recognized by the hash in `store.known` and ignored. Before an external change
 * is reported, the old content is backed up to `.history/`.
 *
 * One `fs.watch` per folder, not `recursive: true`: on Linux a recursive watcher loses files that are
 * replaced via rename (the atomic write method used by the server and many editors).
 */
import { watch, type FSWatcher } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { kindOf, type FileEvent } from '../shared/fileApi.ts'
import { ASSETS_DIR, HISTORY_DIR, TMP_MARK, type FileStore } from './files.ts'

const DEBOUNCE_MS = 150

export async function watchDir(store: FileStore, onEvent: (e: FileEvent) => void): Promise<() => void> {
  // record the initial content of all files so even the first external change has a backup
  for (const e of await store.tree()) {
    if (e.kind === 'folder') continue
    const text = await store.readText(e.path)
    if (text !== null) store.known.set(e.path, text)
  }
  const folders = new Set((await store.tree()).filter((e) => e.kind === 'folder').map((e) => e.path))

  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  let closed = false

  async function check(rel: string) {
    if (closed) return
    const abs = join(store.root, ...rel.split('/'))
    const info = await stat(abs).catch(() => null)
    if (!info) {
      const wasFile = store.known.delete(rel)
      if (folders.delete(rel)) {
        for (const k of [...store.known.keys()]) if (k.startsWith(rel + '/')) store.known.delete(k)
        for (const [k, w] of watchers) if (k === rel || k.startsWith(rel + '/')) { w.close(); watchers.delete(k) }
        onEvent({ type: 'removed', path: rel })
      } else if (wasFile) onEvent({ type: 'removed', path: rel })
      return
    }
    if (info.isDirectory()) {
      if (!folders.has(rel)) { folders.add(rel); onEvent({ type: 'added', path: rel }) }
      if (!watchers.has(rel)) await watchFolder(rel)
      return
    }
    if (!kindOf(rel)) return
    const text = await readFile(abs, 'utf8').catch(() => null)
    if (text === null) return
    const prev = store.known.get(rel)
    if (prev !== undefined && store.version(prev) === store.version(text)) return
    if (prev !== undefined) await store.backup(rel, prev)
    store.known.set(rel, text)
    onEvent({ type: prev === undefined ? 'added' : 'changed', path: rel, version: store.version(text) })
  }

  const ignored = (rel: string) => {
    const segs = rel.split('/')
    return segs[0] === HISTORY_DIR || segs[0] === ASSETS_DIR || rel.includes(TMP_MARK) || segs.some((x) => x.startsWith('.'))
  }
  const schedule = (rel: string) => {
    clearTimeout(timers.get(rel))
    timers.set(rel, setTimeout(() => { timers.delete(rel); void check(rel).catch((err) => console.error('[watch]', rel, err)) }, DEBOUNCE_MS))
  }

  const watchers = new Map<string, FSWatcher>()
  async function watchFolder(dirRel: string) {
    if (closed || watchers.has(dirRel)) return
    const abs = dirRel ? join(store.root, ...dirRel.split('/')) : store.root
    let w: FSWatcher
    try { w = watch(abs, (_type, name) => { if (name) { const rel = dirRel ? `${dirRel}/${name}` : name.toString(); if (!ignored(rel)) schedule(rel) } }) } catch { return }
    w.on('error', () => { w.close(); watchers.delete(dirRel) })
    watchers.set(dirRel, w)
    // content created before the new folder's watcher was attached
    for (const e of await readdir(abs, { withFileTypes: true }).catch(() => [])) {
      const rel = dirRel ? `${dirRel}/${e.name}` : e.name
      if (ignored(rel)) continue
      if (e.isDirectory()) { if (!watchers.has(rel)) { if (!folders.has(rel)) schedule(rel); else await watchFolder(rel) } }
      else if (!store.known.has(rel) && kindOf(rel)) schedule(rel)
    }
  }
  await watchFolder('')

  return () => {
    closed = true
    for (const w of watchers.values()) w.close()
    watchers.clear()
    for (const t of timers.values()) clearTimeout(t)
  }
}
