/** Data shapes of the Specsight file API, used by the server and the browser. */

export type FileKind = 'folder' | 'canvas' | 'doc'
/** `path` relative to `.specsight/` (`/` separator); `name` without extension; `version` only for files. */
export type TreeEntry = { path: string; kind: FileKind; name: string; mtime: number; version?: string }

export type FileEvent =
  /** `by`: id of the browser tab that made the change via the API (that tab ignores its own events); absent = external change */
  | { type: 'changed' | 'added' | 'removed'; path: string; version?: string; by?: string }
  | { type: 'renamed'; from: string; to: string; rewritten: string[] }

/** Header carrying the browser tab id on writes, echoed back as `by` in the resulting event. */
export const CLIENT_HEADER = 'x-specsight-client'

export const CANVAS_EXT = '.canvas.json'
export const DOC_EXT = '.md'

export function kindOf(path: string): 'canvas' | 'doc' | null {
  if (path.endsWith(CANVAS_EXT)) return 'canvas'
  if (path.endsWith(DOC_EXT)) return 'doc'
  return null
}

/** Display name: file name without folder & extension. */
export function displayName(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1)
  const kind = kindOf(base)
  return kind === 'canvas' ? base.slice(0, -CANVAS_EXT.length) : kind === 'doc' ? base.slice(0, -DOC_EXT.length) : base
}
