/**
 * Mode presentasi — penyusun urutan langkah (murni, tanpa React/store).
 * Flowchart ditelusuri depth-first mengikuti panah; sequence diagram dipecah per pesan/note.
 */
import type { AppEdge, AppNode } from '../types'
import { nodeSize } from './nodeFactory'

export type Step = {
  nodeId: string
  /** panah yang dilalui untuk sampai ke langkah ini */
  edgeId?: string
  /** indeks langkah (pesan/note) di dalam sequence diagram; -1 = gambaran umum diagram */
  msg?: number
  /** panah menuju node yang sudah pernah ditampilkan (loop / percabangan bertemu) */
  revisit?: boolean
  label: string
}

export function nodeLabel(n: AppNode): string {
  switch (n.type) {
    case 'shape': return n.data.label
    case 'code': return n.data.title
    case 'text': case 'sticky': return n.data.text
    case 'image': return n.data.name
    case 'sequence': return n.data.title || 'Sequence diagram'
    case 'frame': return n.data.title || 'Grup'
    case 'swimlane': return n.data.title || 'Swimlane'
    case 'table': return n.data.name
    case 'api': return n.data.title || `${n.data.method} ${n.data.url}`
    case 'tree': return n.data.title || 'Struktur folder'
    case 'arrow': return 'Panah'
  }
}

const YES = /^(ya|yes|true|ok|benar|valid|berhasil|sukses|success)/i
const NO = /^(tidak|no|false|gagal|invalid|salah|error|fail)/i
const rank = (e: AppEdge) => { const l = typeof e.label === 'string' ? e.label.trim() : ''; return YES.test(l) ? 0 : NO.test(l) ? 2 : 1 }
const flat = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim()

export function buildSteps(nodes: AppNode[], edges: AppEdge[], startId?: string): Step[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const valid = edges.filter((e) => byId.has(e.source) && byId.has(e.target) && e.source !== e.target)
  const pos = (id: string) => byId.get(id)!.position
  const out = new Map<string, AppEdge[]>()
  const indeg = new Map<string, number>()
  for (const e of valid) {
    out.set(e.source, [...(out.get(e.source) ?? []), e])
    indeg.set(e.target, (indeg.get(e.target) ?? 0) + 1)
  }
  // urutan cabang: "Ya" dulu, lalu tanpa label, lalu "Tidak"; seri → kiri-atas dulu
  for (const list of out.values()) list.sort((a, b) => rank(a) - rank(b) || pos(a.target).y - pos(b.target).y || pos(a.target).x - pos(b.target).x)

  const graph = new Set(valid.flatMap((e) => [e.source, e.target]))
  const loneSeq = nodes.filter((n) => n.type === 'sequence' && !graph.has(n.id)).map((n) => n.id)
  const topLeft = (a: string, b: string) => { const p = pos(a), q = pos(b); return p.y - q.y || p.x - q.x }
  const isStart = (id: string) => { const n = byId.get(id)!; return n.type === 'shape' && n.data.shape === 'terminal' ? 0 : 1 }
  // awal alur: node tanpa panah masuk (Start/End didahulukan) + sequence lepas, urut kiri-atas
  const roots = [...[...graph].filter((id) => !indeg.get(id)), ...loneSeq].sort((a, b) => isStart(a) - isStart(b) || topLeft(a, b))
  const order = [...(startId && byId.has(startId) ? [startId] : []), ...roots]
  // node yang belum terjangkau (mis. siklus tanpa awal) dimulai belakangan, urut posisi
  const rest = [...graph].sort(topLeft)

  const steps: Step[] = []
  const seen = new Set<string>()
  const visit = (id: string, via?: AppEdge) => {
    seen.add(id)
    const n = byId.get(id)!
    const name = flat(nodeLabel(n))
    const vl = via && typeof via.label === 'string' && via.label.trim() ? `${flat(via.label)} → ` : ''
    steps.push({ nodeId: id, ...(via ? { edgeId: via.id } : {}), ...(n.type === 'sequence' ? { msg: -1 } : {}), label: `${vl}${name}` })
    if (n.type === 'sequence') {
      const label = new Map(n.data.participants.map((p) => [p.id, p.label]))
      n.data.messages.forEach((m, i) => {
        const text = m.kind === 'note'
          ? `Catatan (${label.get(m.from) ?? m.from}): ${flat(m.label)}`
          : `${label.get(m.from) ?? m.from} ${m.kind === 'reply' ? '⇢' : '→'} ${label.get(m.to) ?? m.to}${m.label ? `: ${flat(m.label)}` : ''}`
        steps.push({ nodeId: id, msg: i, label: text })
      })
    }
    for (const e of out.get(id) ?? []) {
      if (!seen.has(e.target)) visit(e.target, e)
      else {
        const el = typeof e.label === 'string' && e.label.trim() ? `${flat(e.label)} → ` : ''
        steps.push({ nodeId: e.target, edgeId: e.id, revisit: true, label: `${el}↪ kembali ke ${flat(nodeLabel(byId.get(e.target)!))}` })
      }
    }
  }
  for (const id of [...order, ...rest]) if (!seen.has(id)) visit(id)
  return steps
}

/** Status tampilan tiap node/edge pada langkah ke-`index`. */
export type PresState = 'current' | 'past' | 'future'
export function presentationState(steps: Step[], index: number) {
  const nodes = new Map<string, PresState>()
  const edges = new Map<string, PresState>()
  for (const s of steps.slice(0, Math.max(0, index))) {
    nodes.set(s.nodeId, 'past')
    if (s.edgeId) edges.set(s.edgeId, 'past')
  }
  const cur = steps[index]
  if (cur) {
    nodes.set(cur.nodeId, 'current')
    if (cur.edgeId) edges.set(cur.edgeId, 'current')
  }
  return { nodes, edges }
}

/** Area kamera untuk satu langkah: node aktif (+ asal panahnya), atau baris pesan pada sequence. */
export function focusRect(step: Step, nodes: AppNode[], edges: AppEdge[], msgY?: number): { x: number; y: number; width: number; height: number } | null {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const n = byId.get(step.nodeId)
  if (!n) return null
  const box = (m: AppNode) => { const s = nodeSize(m); return { x1: m.position.x, y1: m.position.y, x2: m.position.x + s.width, y2: m.position.y + s.height } }
  let r = box(n)
  if (n.type === 'sequence' && msgY !== undefined) r = { x1: r.x1, y1: n.position.y + msgY - 160, x2: r.x2, y2: n.position.y + msgY + 160 }
  const e = step.edgeId ? edges.find((x) => x.id === step.edgeId) : undefined
  const src = e && byId.get(e.source)
  if (src && src.type !== 'sequence' && src.type !== 'frame') {
    const b = box(src)
    r = { x1: Math.min(r.x1, b.x1), y1: Math.min(r.y1, b.y1), x2: Math.max(r.x2, b.x2), y2: Math.max(r.y2, b.y2) }
  }
  return { x: r.x1, y: r.y1, width: r.x2 - r.x1, height: r.y2 - r.y1 }
}
