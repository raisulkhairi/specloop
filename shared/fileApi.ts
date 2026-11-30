/** Bentuk data API file Specsight, dipakai server dan browser. */

export type FileKind = 'folder' | 'canvas' | 'doc'
/** `path` relatif terhadap `.specsight/` (pemisah `/`); `name` tanpa ekstensi; `version` hanya untuk file. */
export type TreeEntry = { path: string; kind: FileKind; name: string; mtime: number; version?: string }

export type FileEvent =
  | { type: 'changed' | 'added' | 'removed'; path: string; version?: string }
  | { type: 'renamed'; from: string; to: string; rewritten: string[] }

export const CANVAS_EXT = '.canvas.json'
export const DOC_EXT = '.md'

export function kindOf(path: string): 'canvas' | 'doc' | null {
  if (path.endsWith(CANVAS_EXT)) return 'canvas'
  if (path.endsWith(DOC_EXT)) return 'doc'
  return null
}

/** Nama tampil: nama file tanpa folder & ekstensi. */
export function displayName(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1)
  const kind = kindOf(base)
  return kind === 'canvas' ? base.slice(0, -CANVAS_EXT.length) : kind === 'doc' ? base.slice(0, -DOC_EXT.length) : base
}
