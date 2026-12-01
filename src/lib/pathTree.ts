/** Path operations for the Explorer (the `.specsight/` file tree from the server). Pure. */
import { CANVAS_EXT, DOC_EXT, kindOf, type FileKind, type TreeEntry } from '../../shared/fileApi'

export const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)
const extOf = (kind: FileKind) => (kind === 'canvas' ? CANVAS_EXT : kind === 'doc' ? DOC_EXT : '')

/** Direct children of a folder (`''` = root), in the same order as the server tree. */
export const childrenOf = (tree: TreeEntry[], dir: string) => tree.filter((e) => parentOf(e.path) === dir)

/** A new, unused path in `dir`: `Name`, `Name 2`, `Name 3`, … */
export function uniqueChildPath(tree: TreeEntry[], dir: string, base: string, kind: FileKind): string {
  const taken = new Set(tree.map((e) => e.path.toLowerCase()))
  for (let i = 1; ; i++) {
    const p = joinPath(dir, `${base}${i > 1 ? ` ${i}` : ''}${extOf(kind)}`)
    if (!taken.has(p.toLowerCase())) return p
  }
}

/** Rename an item: folder and extension stay the same. */
export function renamedPath(path: string, name: string): string {
  const kind = kindOf(path)
  return joinPath(parentOf(path), name + (kind ? extOf(kind) : ''))
}

/** An allowed file/folder name (no `/` or `\`, and not starting with a dot); null if invalid. */
export function validName(raw: string): string | null {
  const v = raw.trim()
  return v && !/[\\/]/.test(v) && !v.startsWith('.') ? v : null
}

/** The most recently modified file (canvas/Doc). */
export function latestFile(tree: TreeEntry[]): string | null {
  const files = tree.filter((e) => e.kind !== 'folder')
  return files.length ? files.reduce((a, b) => (b.mtime > a.mtime ? b : a)).path : null
}
