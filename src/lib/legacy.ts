/**
 * Bersihkan sisa fitur AI yang sudah dihapus dari dokumen lama:
 * - pesan komentar dari Syntext Agent (`author: 'ai'`) dibuang, field `author` dihapus;
 *   komentar yang semua pesannya dari AI ikut dihapus
 * - area fokus AI pada gambar (`focus`) dihapus
 * Mengembalikan array yang SAMA bila tidak ada yang berubah.
 */
import type { AppNode } from '../types'

type LegacyMsg = { author?: string }

export function stripLegacyAi(nodes: AppNode[]): AppNode[] {
  let changed = false
  const out: AppNode[] = []
  for (const n of nodes) {
    if (n.type === 'comment') {
      const thread = n.data.thread as (typeof n.data.thread[number] & LegacyMsg)[]
      if (!thread.some((m) => 'author' in m)) { out.push(n); continue }
      changed = true
      const kept = thread.filter((m) => m.author !== 'ai').map(({ author: _a, ...m }) => m)
      if (thread.length && !kept.length) continue
      out.push({ ...n, data: { ...n.data, thread: kept } })
      continue
    }
    if (n.type === 'image' && 'focus' in n.data) {
      changed = true
      const { focus: _f, ...data } = n.data as typeof n.data & { focus?: unknown }
      out.push({ ...n, data })
      continue
    }
    out.push(n)
  }
  return changed ? out : nodes
}
