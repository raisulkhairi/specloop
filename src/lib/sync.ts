import type { FileEvent, TreeEntry } from '../../shared/fileApi'

/**
 * Aturan sinkronisasi file yang terbuka dengan disk. Versi di disk selalu menang: edit lokal yang
 * belum tersimpan tidak dibuang diam-diam: disimpan di banner bentrok (store/useConflict) dan clipboard.
 */
export type ExternalDecision = 'ignore' | 'reload' | 'reload-discard'

/** `diskVersion` null = file sudah tidak ada di disk. */
export function decideOnExternalChange(s: { dirty: boolean; baseVersion: string | null }, diskVersion: string | null): ExternalDecision {
  if (diskVersion !== null && diskVersion === s.baseVersion) return 'ignore'
  return s.dirty ? 'reload-discard' : 'reload'
}

/** Salin teks ke clipboard; gagal (mis. tab tidak fokus) tidak menghentikan pemuatan ulang. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

/**
 * Versi disk terbaru untuk file `path` menurut sebuah event: string = berubah, null = dihapus,
 * undefined = event ini tidak menyangkut isi file tersebut. Rename lewat Explorer yang menulis ulang
 * referensi di file ini tidak memicu event watcher (tulisan server sendiri), jadi versinya diambil dari pohon.
 */
export function externalVersion(e: FileEvent, path: string, tree: TreeEntry[]): string | null | undefined {
  if (e.type === 'renamed') return e.rewritten.includes(path) ? tree.find((x) => x.path === path)?.version ?? null : undefined
  if (e.path !== path) return undefined
  return e.type === 'removed' ? null : e.version ?? null
}

/** Pelacak edit Doc: ketikan saat penyimpanan berjalan tetap tercatat sebagai belum tersimpan. */
export class EditTracker {
  private edits = 0
  private savedAt = 0
  edit() { this.edits++ }
  /** tandai awal penyimpanan; kembalikan penanda untuk `saved` */
  beginSave(): number { return this.edits }
  saved(mark: number) { this.savedAt = Math.max(this.savedAt, mark) }
  reset() { this.savedAt = this.edits }
  get dirty() { return this.edits !== this.savedAt }
}

/** Event yang terlewat selama koneksi SSE putus: bandingkan pohon sebelum dan sesudah tersambung ulang. */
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
