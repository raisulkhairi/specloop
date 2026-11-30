/** Operasi path untuk Explorer (pohon file `.specsight/` dari server). Murni. */
import { CANVAS_EXT, DOC_EXT, kindOf, type FileKind, type TreeEntry } from '../../shared/fileApi'

export const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)
const extOf = (kind: FileKind) => (kind === 'canvas' ? CANVAS_EXT : kind === 'doc' ? DOC_EXT : '')

/** Isi langsung sebuah folder (`''` = root), urutan sama dengan pohon dari server. */
export const childrenOf = (tree: TreeEntry[], dir: string) => tree.filter((e) => parentOf(e.path) === dir)

/** Path baru di `dir` yang belum dipakai: `Nama`, `Nama 2`, `Nama 3`, … */
export function uniqueChildPath(tree: TreeEntry[], dir: string, base: string, kind: FileKind): string {
  const taken = new Set(tree.map((e) => e.path.toLowerCase()))
  for (let i = 1; ; i++) {
    const p = joinPath(dir, `${base}${i > 1 ? ` ${i}` : ''}${extOf(kind)}`)
    if (!taken.has(p.toLowerCase())) return p
  }
}

/** Ganti nama item: folder dan ekstensi tetap. */
export function renamedPath(path: string, name: string): string {
  const kind = kindOf(path)
  return joinPath(parentOf(path), name + (kind ? extOf(kind) : ''))
}

/** Nama file/folder yang boleh dipakai (tanpa `/`, `\`, dan tidak berawalan titik); null bila tidak valid. */
export function validName(raw: string): string | null {
  const v = raw.trim()
  return v && !/[\\/]/.test(v) && !v.startsWith('.') ? v : null
}

/** File (kanvas/Doc) yang terakhir diubah. */
export function latestFile(tree: TreeEntry[]): string | null {
  const files = tree.filter((e) => e.kind !== 'folder')
  return files.length ? files.reduce((a, b) => (b.mtime > a.mtime ? b : a)).path : null
}
