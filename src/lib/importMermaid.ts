import { useDocStore } from '../store/useDocStore'
import { makeNode, nodeSize } from './nodeFactory'
import { autoLayout } from './layout'
import { uid } from './id'
import { detectMermaid, parseMermaidFlowchart, stripFence, type FlowNode } from '../../shared/mermaid'
import { parseSequence } from '../../shared/sequence'
import { SHAPES } from '../../shared/shapeKinds'
import { looksLikeSql, parseMermaidEr, parseSql, type ErdParse } from '../../shared/erd'
import { buildErd, isTable, RELATION_STYLE } from './erdCanvas'
import { DEFAULT_EDGE_STYLE, type AppEdge, type AppNode } from '../types'

export type ImportResult =
  | { ok: true; kind: 'flowchart' | 'sequence' | 'er'; nodeIds: string[]; renamed: Record<string, string>; edges: number; warnings: string[]; summary: string }
  | { ok: false; error: string }

type Opts = {
  /** pojok kiri-atas diagram baru; default: di kanan konten yang sudah ada */
  at?: { x: number; y: number }
  /** ambil snapshot undo (false untuk AI Agent: satu giliran = satu langkah undo) */
  snapshot?: boolean
}

const VALID_ID = /^[\w-]+$/
const THICK_COLOR = '#c4b5fd'

/** Ukuran shape diperbesar bila labelnya panjang supaya teks tidak terpotong. */
function sizeFor(n: FlowNode) {
  const def = SHAPES[n.shape]
  if (['connector', 'offpage', 'merge'].includes(n.shape)) return { width: def.width, height: def.height }
  const [t, r, b, l] = def.inset
  const lines = n.label.split('\n')
  const longest = Math.max(...lines.map((s) => s.length))
  const width = Math.min(360, Math.max(def.width, Math.ceil((longest * 7.3 + 10) / (1 - l - r))))
  // teks dibungkus bila lebar mentok
  const rows = lines.reduce((s, line) => s + Math.max(1, Math.ceil((line.length * 7.3) / (width * (1 - l - r) - 10))), 0)
  const height = Math.min(220, Math.max(def.height, Math.ceil((rows * 16 + 10) / (1 - t - b))))
  return { width, height }
}

/** Titik pojok untuk diagram baru: kanan konten yang ada, sejajar atasnya. */
function originFor(existing: AppNode[]) {
  if (!existing.length) return { x: 0, y: 0 }
  return {
    x: Math.max(...existing.map((n) => n.position.x + nodeSize(n).width)) + 120,
    y: Math.min(...existing.map((n) => n.position.y)),
  }
}

/** Impor teks Mermaid (flowchart/graph atau sequenceDiagram) ke kanvas. Node baru terpilih. */
export function importMermaid(text: string, opts: Opts = {}): ImportResult {
  const src = stripFence(text)
  const kind = detectMermaid(src) ?? (looksLikeSql(src) ? 'sql' : null)
  if (!kind) return { ok: false, error: 'Bukan diagram yang didukung — baris pertama harus "flowchart TD", "graph LR", "sequenceDiagram", "erDiagram", atau SQL CREATE TABLE.' }
  const st = useDocStore.getState()
  const origin = opts.at ?? originFor(st.nodes)
  const commit = (nodes: AppNode[], edges: AppEdge[]) => {
    if (opts.snapshot !== false) st.snapshot()
    st.setGraph([...st.nodes.map((n) => ({ ...n, selected: false }) as AppNode), ...nodes.map((n) => ({ ...n, selected: true }) as AppNode)], [...st.edges, ...edges])
  }

  if (kind === 'er' || kind === 'sql') {
    const r: ErdParse = kind === 'er' ? parseMermaidEr(src) : parseSql(src)
    if (!r.ok) return { ok: false, error: `Baris ${r.line}: ${r.error}` }
    const { nodes, edges } = buildErd(r.tables, r.relations, new Set(st.nodes.map((n) => n.id)))
    // relasi ke tabel yang sudah ada di kanvas (dicocokkan dengan nama tabel; kolom tujuan default = PK)
    const existing = new Map(st.nodes.filter(isTable).map((n) => [n.data.name.toLowerCase(), n]))
    const warnings = [...r.warnings]
    for (const rel of r.relations) {
      if (r.tables.some((t) => t.name === rel.to)) continue
      const parent = existing.get(rel.to.toLowerCase())
      const child = nodes.find((n) => n.data.name === rel.from)
      if (!parent || !child) { warnings.push(`Tabel ${rel.to} (referensi ${rel.from}.${rel.fromColumn ?? ''}) tidak ditemukan`); continue }
      const tc = (rel.toColumn ? parent.data.columns.find((c) => c.name === rel.toColumn) : parent.data.columns.find((c) => c.pk))?.id
      const sc = rel.fromColumn ? child.data.columns.find((c) => c.name === rel.fromColumn)?.id : undefined
      edges.push({
        id: uid('e'), source: child.id, target: parent.id, type: 'floating',
        data: { ...RELATION_STYLE, relation: rel.card, ...(sc ? { sourceColumn: sc } : {}), ...(tc ? { targetColumn: tc } : {}), ...(rel.optional ? { optional: true } : {}) },
      })
    }
    // FK → PK: tabel induk di kanan
    const laid = autoLayout(nodes, edges.filter((e) => nodes.some((n) => n.id === e.target)), 'LR')
    const minX = Math.min(...laid.map((n) => n.position.x)), minY = Math.min(...laid.map((n) => n.position.y))
    const placed = laid.map((n) => ({ ...n, position: { x: n.position.x - minX + origin.x, y: n.position.y - minY + origin.y } }) as AppNode)
    commit(placed, edges)
    return {
      ok: true, kind: 'er', nodeIds: placed.map((n) => n.id), renamed: {}, edges: edges.length, warnings,
      summary: `ERD: ${r.tables.length} tabel, ${edges.length} relasi`,
    }
  }

  if (kind === 'sequence') {
    const r = parseSequence(src)
    if (!r.ok) return { ok: false, error: `Baris ${r.line}: ${r.error}` }
    const n = makeNode({ kind: 'sequence', data: r.data }, origin)
    commit([n], [])
    return {
      ok: true, kind, nodeIds: [n.id], renamed: {}, edges: 0, warnings: [],
      summary: `Sequence diagram: ${r.data.participants.length} participant, ${r.data.messages.length} langkah`,
    }
  }

  const r = parseMermaidFlowchart(src)
  if (!r.ok) return { ok: false, error: `Baris ${r.line}: ${r.error}` }
  const { chart } = r
  const taken = new Set(st.nodes.map((n) => n.id))
  const renamed: Record<string, string> = {}
  const idOf = new Map<string, string>()
  for (const n of [...chart.groups, ...chart.nodes]) {
    let id = VALID_ID.test(n.id) ? n.id : uid()
    while (taken.has(id)) id = `${VALID_ID.test(n.id) ? n.id : 'n'}_${uid('').slice(1, 5)}`
    if (id !== n.id) renamed[n.id] = id
    taken.add(id)
    idOf.set(n.id, id)
  }

  const frames: AppNode[] = chart.groups.map((g) =>
    makeNode({ kind: 'frame', title: g.title, color: g.color, members: g.members.map((m) => idOf.get(m)!).filter(Boolean) }, { x: 0, y: 0 }, idOf.get(g.id)!))
  const shapes: AppNode[] = chart.nodes.map((n) => ({
    ...makeNode({ kind: 'shape', shape: n.shape, label: n.label, color: n.color }, { x: 0, y: 0 }, idOf.get(n.id)!),
    ...sizeFor(n),
  }))
  const edges: AppEdge[] = chart.edges.map((e) => ({
    id: uid('e'), source: idOf.get(e.source)!, target: idOf.get(e.target)!, type: 'floating',
    ...(e.label ? { label: e.label.replace(/\n/g, ' ') } : {}),
    data: { ...DEFAULT_EDGE_STYLE, dashed: e.dashed, arrow: e.arrow, ...(e.thick ? { color: THICK_COLOR } : {}) },
  }))

  // layout hanya untuk diagram baru, lalu geser ke titik tujuan
  const laid = autoLayout([...frames, ...shapes], edges, chart.direction)
  const minX = Math.min(...laid.map((n) => n.position.x)), minY = Math.min(...laid.map((n) => n.position.y))
  const titleH = chart.title ? 70 : 0
  const placed: AppNode[] = laid.map((n) => ({ ...n, position: { x: n.position.x - minX + origin.x, y: n.position.y - minY + origin.y + titleH } }) as AppNode)
  if (chart.title) placed.unshift(makeNode({ kind: 'text', text: chart.title, fontSize: 28 }, { x: origin.x, y: origin.y }))

  commit(placed, edges)
  return {
    ok: true, kind: 'flowchart', nodeIds: placed.map((n) => n.id), renamed, edges: edges.length, warnings: chart.warnings,
    summary: `Flowchart: ${chart.nodes.length} node, ${edges.length} panah${chart.groups.length ? `, ${chart.groups.length} grup` : ''}`,
  }
}
