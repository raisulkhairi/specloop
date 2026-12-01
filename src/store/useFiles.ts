/**
 * The `.specsight/` file tree from the server + a cache of canvas contents for Doc embeds. Not stored in the browser:
 * always loaded from the server and updated via SSE events.
 */
import { create } from 'zustand'
import type { FileEvent, TreeEntry } from '../../shared/fileApi'
import { displayName } from '../../shared/fileApi'
import type { AppEdge, AppNode } from '../types'
import { getInfo, getTree, readFile, subscribe, type ServerInfo } from '../lib/api'
import { normalizeCanvas, parseCanvasText } from '../lib/canvasFile'
import { placeUnpositioned } from '../lib/layout'
import { diffTrees } from '../lib/sync'

export type CanvasCache = { nodes: AppNode[]; edges: AppEdge[]; version: string } | { error: string }

type State = {
  info: ServerInfo | null
  tree: TreeEntry[]
  loaded: boolean
  error: string | null
  canvases: Record<string, CanvasCache | undefined>
  load: () => Promise<void>
  refreshTree: () => Promise<void>
  loadCanvas: (path: string) => Promise<void>
}

type Listener = (e: FileEvent) => void
const listeners = new Set<Listener>()
/** Listen to file events (after the tree & cache are updated). */
export function onFileEvent(fn: Listener): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Save all pending edits (Editor & Doc) — called before rename/move/delete via the Explorer. */
const flushers = new Set<() => Promise<void>>()
export function registerFlush(fn: () => Promise<void>): () => void {
  flushers.add(fn)
  return () => { flushers.delete(fn) }
}
export async function flushAll(): Promise<void> {
  await Promise.all([...flushers].map((f) => f().catch(() => undefined)))
}

/** Unsaved-edit checks (Editor & Doc) — for the warning when the tab is closed. */
const dirtyChecks = new Set<() => boolean>()
export function registerDirty(fn: () => boolean): () => void {
  dirtyChecks.add(fn)
  return () => { dirtyChecks.delete(fn) }
}
export const anyDirty = () => [...dirtyChecks].some((f) => f())

let unsubscribe: (() => void) | null = null
const loading = new Set<string>()

const affected = (path: string, e: FileEvent) => (e.type === 'renamed'
  ? path === e.from || path.startsWith(e.from + '/') || e.rewritten.includes(path)
  : path === e.path || path.startsWith(e.path + '/'))

export const useFiles = create<State>()((set, get) => ({
  info: null,
  tree: [],
  loaded: false,
  error: null,
  canvases: {},

  load: async () => {
    try {
      const [info, tree] = await Promise.all([getInfo(), getTree()])
      set({ info, tree, loaded: true, error: null })
    } catch (err) {
      set({ loaded: true, error: (err as Error).message })
      return
    }
    unsubscribe ??= subscribe(
      (e) => {
        set((s) => ({ canvases: Object.fromEntries(Object.entries(s.canvases).filter(([p]) => !affected(p, e))) }))
        void get().refreshTree().then(() => { for (const fn of listeners) fn(e) })
      },
      // connection lost (e.g. server restarted): missed events are reconstructed from the old vs new tree
      () => {
        const prev = get().tree
        set({ canvases: {} })
        void get().refreshTree().then(() => { for (const e of diffTrees(prev, get().tree)) for (const fn of listeners) fn(e) })
      },
    )
  },

  refreshTree: async () => {
    try { set({ tree: await getTree(), error: null }) } catch (err) { set({ error: (err as Error).message }) }
  },

  loadCanvas: async (path) => {
    if (get().canvases[path] || loading.has(path)) return
    loading.add(path)
    try {
      const { content, version } = await readFile(path)
      const p = parseCanvasText(content)
      let entry: CanvasCache
      if (!p.ok) entry = { error: `Invalid JSON (line ${p.line})` }
      else {
        // nodes without a position are laid out for display only; the file is written only when the canvas is opened in the Editor
        const c = normalizeCanvas(p.raw, displayName(path))
        entry = { nodes: placeUnpositioned(c.nodes, c.edges, c.needsLayout), edges: c.edges, version }
      }
      set((s) => ({ canvases: { ...s.canvases, [path]: entry } }))
    } catch (err) {
      set((s) => ({ canvases: { ...s.canvases, [path]: { error: (err as Error).message } } }))
    } finally {
      loading.delete(path)
    }
  },
}))

// dev mode: this module can be replaced by HMR (a new empty store) → reload and drop the old SSE subscription
if (import.meta.hot) {
  if (import.meta.hot.data.loaded) void useFiles.getState().load()
  import.meta.hot.dispose((data) => { data.loaded = true; unsubscribe?.(); unsubscribe = null })
}
