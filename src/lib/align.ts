/**
 * Align & distribute — logika murni. Frame membawa isinya; node yang induk frame-nya ikut dipilih
 * bergerak bersama induknya (tidak disejajarkan sendiri).
 */
import type { AppNode } from '../types'
import { nodeSize } from './nodeFactory'
import { descendants, isContainer, parentMap, reassignDropped } from './frames'

export const ALIGN_OPS = ['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom', 'distribute-h', 'distribute-v'] as const
export type ArrangeOp = (typeof ALIGN_OPS)[number]
export const isDistribute = (op: ArrangeOp) => op.startsWith('distribute')
export const minFor = (op: ArrangeOp) => (isDistribute(op) ? 3 : 2)

type Box = { id: string; x: number; y: number; w: number; h: number }

/** Node yang benar-benar diatur: terpilih dan tidak punya leluhur yang juga terpilih. */
export function arrangeTargets(nodes: AppNode[], ids: Iterable<string>): AppNode[] {
  const want = new Set(ids)
  const parents = parentMap(nodes)
  const hasSelectedAncestor = (id: string) => {
    const seen = new Set<string>()
    let p = parents.get(id)
    while (p && !seen.has(p)) { if (want.has(p)) return true; seen.add(p); p = parents.get(p) }
    return false
  }
  return nodes.filter((n) => want.has(n.id) && !hasSelectedAncestor(n.id))
}

/** Posisi baru (pojok kiri-atas) untuk tiap kotak. */
function targets(boxes: Box[], op: ArrangeOp): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>()
  const x1 = Math.min(...boxes.map((b) => b.x)), x2 = Math.max(...boxes.map((b) => b.x + b.w))
  const y1 = Math.min(...boxes.map((b) => b.y)), y2 = Math.max(...boxes.map((b) => b.y + b.h))
  if (isDistribute(op)) {
    const h = op === 'distribute-h'
    // urut berdasarkan titik tengah; kotak pertama & terakhir tetap, celah antar tepi disamakan
    const sorted = [...boxes].sort((a, b) => (h ? a.x + a.w / 2 - (b.x + b.w / 2) : a.y + a.h / 2 - (b.y + b.h / 2)))
    const first = sorted[0], last = sorted[sorted.length - 1]
    const start = h ? first.x : first.y
    const end = h ? last.x + last.w : last.y + last.h
    const sizes = sorted.reduce((s, b) => s + (h ? b.w : b.h), 0)
    const gap = (end - start - sizes) / (sorted.length - 1)
    let cur = start
    for (const b of sorted) {
      out.set(b.id, h ? { x: Math.round(cur), y: b.y } : { x: b.x, y: Math.round(cur) })
      cur += (h ? b.w : b.h) + gap
    }
    return out
  }
  for (const b of boxes) {
    const x = op === 'left' ? x1 : op === 'right' ? x2 - b.w : op === 'hcenter' ? (x1 + x2) / 2 - b.w / 2 : b.x
    const y = op === 'top' ? y1 : op === 'bottom' ? y2 - b.h : op === 'vcenter' ? (y1 + y2) / 2 - b.h / 2 : b.y
    out.set(b.id, { x: Math.round(x), y: Math.round(y) })
  }
  return out
}

/** Terapkan align/distribute pada node `ids`. Mengembalikan array yang sama bila tidak ada perubahan. */
export function arrange(nodes: AppNode[], ids: Iterable<string>, op: ArrangeOp): AppNode[] {
  const sel = arrangeTargets(nodes, ids)
  if (sel.length < minFor(op)) return nodes
  const boxes: Box[] = sel.map((n) => { const s = nodeSize(n); return { id: n.id, x: n.position.x, y: n.position.y, w: s.width, h: s.height } })
  const to = targets(boxes, op)
  const delta = new Map<string, { dx: number; dy: number }>()
  for (const b of boxes) {
    const t = to.get(b.id)!
    const d = { dx: t.x - b.x, dy: t.y - b.y }
    if (!d.dx && !d.dy) continue
    delta.set(b.id, d)
    const n = sel.find((x) => x.id === b.id)!
    if (isContainer(n)) for (const m of descendants(n.id, nodes)) if (!delta.has(m)) delta.set(m, d)
  }
  if (!delta.size) return nodes
  const moved = nodes.map((n) => {
    const d = delta.get(n.id)
    return d ? ({ ...n, position: { x: n.position.x + d.dx, y: n.position.y + d.dy } } as AppNode) : n
  })
  // node yang bergeser keluar/masuk frame mengikuti posisinya, sama seperti saat di-drag
  return reassignDropped(moved, sel.map((n) => n.id))
}
