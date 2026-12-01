/**
 * Edit conflict: the open file was changed externally (e.g. by Claude) while the developer had unsaved
 * edits. The disk version is shown, but the developer's edits are kept here (and in the clipboard) until
 * the developer decides: keep their own edits (overwriting disk; the disk version stays in .history), copy, or dismiss.
 */
import { create } from 'zustand'
import { readFile, writeFile } from '../lib/api'
import { copyText } from '../lib/sync'
import { useDocStore } from './useDocStore'

/** reason: 'external' = the file changed on disk; 'unsaved' = the file was closed while its edits could not be saved (server unreachable) */
export type Conflict = { path: string; kind: 'canvas' | 'doc'; mine: string; reason?: 'external' | 'unsaved' }

type State = {
  current: Conflict | null
  /** bumped whenever the developer's edits are restored → the open Doc reloads its file */
  restored: { path: string; n: number } | null
}

export const useConflict = create<State>(() => ({ current: null, restored: null }))

export async function reportConflict(c: Conflict): Promise<void> {
  await copyText(c.mine)
  useConflict.setState({ current: c })
}

export const dismissConflict = () => useConflict.setState({ current: null })

/** Current disk content (null = the file no longer exists). */
export async function diskText(path: string): Promise<{ content: string | null; version: string | null }> {
  try { return await readFile(path) } catch (err) {
    if ((err as { status?: number }).status === 404) return { content: null, version: null }
    throw err
  }
}

/** Write the developer's edits over the latest disk version. false = disk changed again midway (try again). */
export async function keepMine(): Promise<boolean> {
  const c = useConflict.getState().current
  if (!c) return false
  const disk = await diskText(c.path)
  const r = await writeFile(c.path, c.mine, disk.version)
  if (!r.ok) return false
  useConflict.setState((s) => ({ current: null, restored: { path: c.path, n: (s.restored?.n ?? 0) + 1 } }))
  const st = useDocStore.getState()
  if (c.kind === 'canvas' && st.currentId === c.path) await st.applyExternal(r.version)
  return true
}
