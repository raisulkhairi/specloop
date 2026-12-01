import type { FileEvent, TreeEntry } from '../../shared/fileApi'

/**
 * Rules for syncing open files with disk. The disk version always wins: unsaved local edits
 * are not silently discarded: they are kept in the conflict banner (store/useConflict) and the clipboard.
 */
export type ExternalDecision = 'ignore' | 'reload' | 'reload-discard'

/** `diskVersion` null = the file no longer exists on disk. */
export function decideOnExternalChange(s: { dirty: boolean; baseVersion: string | null }, diskVersion: string | null): ExternalDecision {
  if (diskVersion !== null && diskVersion === s.baseVersion) return 'ignore'
  return s.dirty ? 'reload-discard' : 'reload'
}

/** Copy text to the clipboard; failure (e.g. tab not focused) doesn't stop the reload. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

/**
 * Latest disk version of file `path` according to an event: string = changed, null = deleted,
 * undefined = this event doesn't concern that file's content. A rename via the Explorer that rewrites
 * references in this file doesn't trigger a watcher event (the server's own write), so the version is taken from the tree.
 */
export function externalVersion(e: FileEvent, path: string, tree: TreeEntry[]): string | null | undefined {
  if (e.type === 'renamed') return e.rewritten.includes(path) ? tree.find((x) => x.path === path)?.version ?? null : undefined
  if (e.path !== path) return undefined
  return e.type === 'removed' ? null : e.version ?? null
}

/** Doc edit tracker: typing while a save is in progress is still counted as unsaved. */
export class EditTracker {
  private edits = 0
  private savedAt = 0
  edit() { this.edits++ }
  /** mark the start of a save; return a marker for `saved` */
  beginSave(): number { return this.edits }
  saved(mark: number) { this.savedAt = Math.max(this.savedAt, mark) }
  reset() { this.savedAt = this.edits }
  get dirty() { return this.edits !== this.savedAt }
}

/** Events missed while the SSE connection was down: compare the tree before and after reconnecting. */
export function diffTrees(prev: TreeEntry[], next: TreeEntry[]): FileEvent[] {
  const files = (t: TreeEntry[]) => new Map(t.filter((e) => e.kind !== 'folder').map((e) => [e.path, e.version]))
  const a = files(prev), b = files(next)
  const out: FileEvent[] = []
  for (const [path, version] of b) {
    if (!a.has(path)) out.push({ type: 'added', path, version })
    else if (a.get(path) !== version) out.push({ type: 'changed', path, version })
  }
  for (const path of a.keys()) if (!b.has(path)) out.push({ type: 'removed', path })
  return out.sort((x, y) => ['changed', 'added', 'removed'].indexOf(x.type) - ['changed', 'added', 'removed'].indexOf(y.type))
}
