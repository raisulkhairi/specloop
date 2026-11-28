/**
 * Embed elemen kanvas di Doc (PRD, spesifikasi, …). Disimpan di markdown sebagai blok kode berbahasa `embed`:
 *
 *   ```embed
 *   doc: <path file kanvas, mis. flows/login.canvas.json>
 *   node: <id elemen>        ← tanpa baris ini = seluruh kanvas
 *   ```
 *
 * Isi tidak disalin: pratinjau Doc selalu membaca elemen terbaru dari file Editor-nya,
 * jadi perubahan di Editor langsung terlihat di Doc. Viewer markdown lain tetap menampilkannya sebagai blok kode.
 */
import type { AppNode } from '../types'
import { nodeLabel } from './presentation'

export const EMBED_LANG = 'embed'
export type EmbedRef = { doc: string; node?: string }

export function embedSnippet(ref: EmbedRef): string {
  return ['```' + EMBED_LANG, `doc: ${ref.doc}`, ...(ref.node ? [`node: ${ref.node}`] : []), '```'].join('\n')
}

export function parseEmbed(body: string): EmbedRef | null {
  // path boleh berisi spasi → ambil sampai akhir baris
  const get = (k: string) => body.match(new RegExp(`^\\s*${k}\\s*[:=][ \\t]*(.+?)[ \\t]*$`, 'm'))?.[1]
  const doc = get('doc')
  return doc ? { doc, ...(get('node') ? { node: get('node') } : {}) } : null
}

export const TYPE_LABEL: Record<AppNode['type'], string> = {
  api: 'API contract', tree: 'Struktur folder', table: 'Tabel ERD', sequence: 'Sequence diagram', swimlane: 'Swimlane',
  frame: 'Frame / grup', code: 'Code block', shape: 'Bentuk', text: 'Teks', sticky: 'Sticky note', image: 'Gambar', arrow: 'Panah', comment: 'Komentar',
}
/** urutan tampil di pemilih: elemen "dokumen" dulu, bentuk kecil belakangan */
const ORDER: AppNode['type'][] = ['api', 'tree', 'table', 'sequence', 'swimlane', 'frame', 'code', 'image', 'sticky', 'text', 'shape']

export type EmbedItem = { node: AppNode; label: string; type: string }
/** Elemen yang bisa di-embed dari satu kanvas (panah bebas & komentar tidak). */
export function embeddable(nodes: AppNode[]): EmbedItem[] {
  return nodes
    .filter((n) => n.type !== 'arrow' && n.type !== 'comment')
    .map((n) => ({ node: n, label: flat(nodeLabel(n)) || TYPE_LABEL[n.type], type: TYPE_LABEL[n.type] }))
    .sort((a, b) => ORDER.indexOf(a.node.type) - ORDER.indexOf(b.node.type) || a.label.localeCompare(b.label))
}
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Semua embed di sebuah markdown (untuk menghitung / memeriksa tautan rusak). */
export function findEmbeds(markdown: string): EmbedRef[] {
  const out: EmbedRef[] = []
  for (const m of markdown.matchAll(/^```embed[^\n]*\n([\s\S]*?)^```/gm)) {
    const r = parseEmbed(m[1])
    if (r) out.push(r)
  }
  return out
}
