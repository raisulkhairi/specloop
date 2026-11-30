/**
 * Format file kanvas `*.canvas.json` di `.specsight/`.
 *
 * - `normalizeCanvas`: file longgar tulisan Claude/developer → node & edge lengkap untuk editor. Field yang
 *   dikosongkan diisi default yang sama dengan `makeNode`; tinggi node yang mengikuti isi dihitung ulang.
 * - `serializeCanvas`: state editor → teks file yang ringkas. Field bernilai default tidak ditulis, sehingga
 *   file minimal tidak membengkak setelah satu node digeser.
 *
 * Keduanya murni. Id yang dibuat otomatis deterministik supaya file yang sama selalu menghasilkan state yang sama.
 */
import type { AppEdge, AppNode, ApiResponse, Lane } from '../types'
import { DEFAULT_EDGE_STYLE } from '../types'
import { SHAPE_KINDS } from '../../shared/shapeKinds'
import { DEFAULT_SEQ_COLOR, parseSequence, sequenceSize, type SequenceData } from '../../shared/sequence'
import { tableSize } from '../../shared/erd'
import { CODE_SIZE, FRAME_SIZE, LANE_SIZE, makeNode, POOL_TITLE_H, SHAPE_SIZE } from './nodeFactory'
import { initialCodeWidth } from './codeSize'
import { treeSize } from './fileTree'
import { apiSize, statusText } from './apiContract'
import { pruneRefs } from './integrity'

export type CanvasFile = { specsight: 1; name: string; nodes: unknown[]; edges: unknown[] }
export type Canvas = { name: string; nodes: AppNode[]; edges: AppEdge[] }
export type NormalizedCanvas = Canvas & { warnings: string[]; needsLayout: string[] }

type NodeType = AppNode['type']
type Raw = Record<string, unknown>

export const CONTENT_SIZED: ReadonlySet<NodeType> = new Set<NodeType>(['table', 'api', 'tree', 'sequence'])
const NODE_TYPES: ReadonlySet<string> = new Set<NodeType>(['shape', 'code', 'text', 'sticky', 'image', 'arrow', 'sequence', 'frame', 'table', 'tree', 'api', 'swimlane', 'comment'])
/** key data yang selalu ditulis: penentu default lain, atau isi utama node (label) */
const IDENTITY: Partial<Record<NodeType, string[]>> = { shape: ['shape', 'label'], swimlane: ['orientation'], image: ['imageId'] }
const ORIGIN = { x: 0, y: 0 }

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]))
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined)
    return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]))
  }
  return false
}

// ---------------------------------------------------------------- default

/** Node default untuk type ini; hanya key identitas dari `data` yang dipakai. */
function baseNode(type: NodeType, data: Raw, id: string): AppNode {
  switch (type) {
    case 'shape': {
      const shape = (SHAPE_KINDS as readonly string[]).includes(data.shape as string) ? (data.shape as (typeof SHAPE_KINDS)[number]) : 'process'
      return makeNode({ kind: 'shape', shape }, ORIGIN, id)
    }
    case 'swimlane': return fixIds(makeNode({ kind: 'swimlane', orientation: data.orientation === 'vertical' ? 'vertical' : 'horizontal' }, ORIGIN, id))
    case 'image': return makeNode({ kind: 'image', imageId: str(data.imageId) ?? '', width: 300, height: 200 }, ORIGIN, id)
    case 'arrow': return makeNode({ kind: 'arrow', style: { line: data.line === 'straight' || data.line === 'curve' ? data.line : 'step' } }, ORIGIN, id)
    case 'table': return fixIds(makeNode({ kind: 'table' }, ORIGIN, id))
    default: return makeNode({ kind: type } as Parameters<typeof makeNode>[0], ORIGIN, id)
  }
}

/** Id kolom/lajur/response yang hilang → deterministik. */
function fixIds(n: AppNode): AppNode {
  if (n.type === 'table') return { ...n, data: { ...n.data, columns: n.data.columns.map((c) => ({ ...c, id: `c_${c.name}` })) } }
  if (n.type === 'swimlane') return { ...n, data: { ...n.data, lanes: n.data.lanes.map((l, i) => ({ ...l, id: `${n.id}_l${i + 1}` })) } }
  return n
}

/** Ukuran default node dari datanya (`width` = lebar yang sudah ditentukan, untuk node yang tingginya mengikuti lebar). */
function defaultSize(n: AppNode, width?: number): { width?: number; height?: number } {
  switch (n.type) {
    case 'shape': return SHAPE_SIZE[n.data.shape]
    case 'code': return { width: initialCodeWidth(n.data.code), height: CODE_SIZE.height }
    case 'sticky': return { width: 180, height: 160 }
    case 'frame': return FRAME_SIZE
    case 'table': return tableSize(n.data, width)
    case 'tree': return treeSize(n.data.source, width)
    case 'api': return apiSize(n.data, width)
    case 'sequence': return sequenceSize(n.data)
    case 'swimlane': {
      const total = n.data.lanes.reduce((s, l) => s + l.size, 0)
      return n.data.orientation === 'horizontal' ? { width: 960, height: POOL_TITLE_H + total } : { width: total, height: 640 }
    }
    case 'arrow': { const b = baseNode('arrow', n.data, n.id); return { width: b.width, height: b.height } }
    case 'image': return { width: 300, height: 200 }
    default: return {}
  }
}

/** Data default node ini (untuk menentukan key yang tidak perlu ditulis). */
const defaultData = (n: AppNode): Raw => baseNode(n.type, n.data as Raw, n.id).data as Raw

// ---------------------------------------------------------------- normalisasi

function mergeData(type: NodeType, base: Raw, raw: Raw, id: string, warn: (m: string) => void): Raw {
  const data: Raw = { ...base, ...raw }
  switch (type) {
    case 'shape':
      if (raw.shape !== undefined && raw.shape !== base.shape) warn(`Node "${id}": shape "${String(raw.shape)}" tidak dikenal, dipakai "process".`)
      data.shape = base.shape
      break
    case 'table':
      if (Array.isArray(raw.columns)) {
        data.columns = raw.columns.filter(isObj).map((c, j) => {
          const name = str(c.name) ?? `kolom_${j + 1}`
          return { ...c, id: str(c.id) ?? `c_${name}`, name, type: str(c.type) ?? '' }
        })
      }
      break
    case 'swimlane':
      if (Array.isArray(raw.lanes)) {
        const size = LANE_SIZE[data.orientation === 'vertical' ? 'vertical' : 'horizontal']
        data.lanes = raw.lanes.map((l, j): Lane => {
          const o: Raw = isObj(l) ? l : { label: String(l) }
          return { id: str(o.id) ?? `${id}_l${j + 1}`, label: str(o.label) ?? `Lajur ${j + 1}`, size: num(o.size) ?? size, members: Array.isArray(o.members) ? o.members.filter((m): m is string => typeof m === 'string') : [] }
        })
      }
      break
    case 'api':
      if (Array.isArray(raw.responses)) {
        data.responses = raw.responses.filter(isObj).map((r, j): ApiResponse => {
          const status = num(r.status) ?? 200
          return { id: str(r.id) ?? `${id}_r${j + 1}`, status, description: str(r.description) ?? statusText(status), body: str(r.body) ?? '' }
        })
      }
      break
    case 'comment': {
      const text = str(raw.text)
      delete data.text
      if (!Array.isArray(raw.thread)) data.thread = text?.trim() ? [{ id: 'm1', text: text.trim(), at: Date.now() }] : []
      else data.thread = raw.thread.filter(isObj).map((m, j) => ({ ...m, id: str(m.id) ?? `m${j + 1}`, text: str(m.text) ?? '', at: num(m.at) ?? Date.now() }))
      break
    }
    case 'sequence': {
      const source = str(raw.source)
      delete data.source
      if (source !== undefined) {
        const r = parseSequence(source, { color: str(raw.color) ?? DEFAULT_SEQ_COLOR })
        if (r.ok) Object.assign(data, r.data as unknown as Raw, str(raw.title) ? { title: raw.title } : {})
        else { warn(`Node "${id}": sumber sequence tidak valid (baris ${r.line}: ${r.error}), dipakai contoh bawaan.`); Object.assign(data, base) }
      }
      break
    }
  }
  return data
}

function normalizeNode(raw: unknown, index: number, seen: Set<string>, warn: (m: string) => void): { node: AppNode; placed: boolean } | null {
  if (!isObj(raw)) { warn(`Node ke-${index + 1} bukan objek, dibuang.`); return null }
  const id = str(raw.id)?.trim() || `n${index + 1}`
  if (!str(raw.id)?.trim()) warn(`Node ke-${index + 1} tanpa id, diberi id "${id}".`)
  if (seen.has(id)) { warn(`Node "${id}" duplikat, yang berikutnya dibuang.`); return null }
  const type = str(raw.type)
  if (!type || !NODE_TYPES.has(type)) { warn(`Node "${id}": type "${String(raw.type)}" tidak dikenal, dibuang.`); return null }
  seen.add(id)
  const t = type as NodeType
  const rawData = isObj(raw.data) ? raw.data : {}
  const base = baseNode(t, rawData, id)
  const data = mergeData(t, base.data as Raw, rawData, id, warn)
  const pos = isObj(raw.position) && num(raw.position.x) !== undefined && num(raw.position.y) !== undefined
    ? { x: raw.position.x as number, y: raw.position.y as number } : null
  const node = { id, type: t, position: pos ?? { x: 0, y: 0 }, data } as AppNode
  const w = num(raw.width), h = num(raw.height)
  const def = defaultSize(node, w)
  const width = w ?? def.width
  const height = CONTENT_SIZED.has(t) ? def.height : h ?? def.height
  return { node: { ...node, ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}) } as AppNode, placed: !!pos }
}

function normalizeEdge(raw: unknown, index: number, ids: Set<string>, used: Set<string>, warn: (m: string) => void): AppEdge | null {
  if (!isObj(raw)) { warn(`Edge ke-${index + 1} bukan objek, dibuang.`); return null }
  const source = str(raw.source), target = str(raw.target)
  const label = str(raw.id) ?? `ke-${index + 1}`
  if (!source || !target || !ids.has(source) || !ids.has(target)) {
    warn(`Edge "${label}": ujung "${source ?? '?'}" → "${target ?? '?'}" tidak ada, dibuang.`)
    return null
  }
  let id = str(raw.id)
  if (!id || used.has(id)) {
    if (id) warn(`Edge "${id}" duplikat, diberi id baru.`)
    const stem = `e_${source}_${target}`
    id = stem
    for (let k = 2; used.has(id); k++) id = `${stem}_${k}`
  }
  used.add(id)
  const e: AppEdge = { id, source, target, type: str(raw.type) ?? 'floating' }
  if (str(raw.sourceHandle)) e.sourceHandle = raw.sourceHandle as string
  if (str(raw.targetHandle)) e.targetHandle = raw.targetHandle as string
  if (str(raw.label) !== undefined) e.label = raw.label as string
  if (isObj(raw.data)) e.data = raw.data as AppEdge['data']
  return e
}

export function normalizeCanvas(raw: unknown, fallbackName: string): NormalizedCanvas {
  const warnings: string[] = []
  const warn = (m: string) => { warnings.push(m) }
  if (!isObj(raw)) return { name: fallbackName, nodes: [], edges: [], warnings: ['Isi file bukan objek kanvas ({ "nodes": [...], "edges": [...] }).'], needsLayout: [] }
  const seen = new Set<string>()
  const needsLayout: string[] = []
  const nodes: AppNode[] = []
  ;(Array.isArray(raw.nodes) ? raw.nodes : []).forEach((n, i) => {
    const r = normalizeNode(n, i, seen, warn)
    if (!r) return
    nodes.push(r.node)
    if (!r.placed) needsLayout.push(r.node.id)
  })
  const used = new Set<string>()
  const edges = (Array.isArray(raw.edges) ? raw.edges : []).flatMap((e, i) => normalizeEdge(e, i, seen, used, warn) ?? [])
  const pruned = pruneRefs(nodes, edges)
  return { name: str(raw.name)?.trim() || fallbackName, nodes: pruned.nodes, edges: pruned.edges, warnings, needsLayout }
}

// ---------------------------------------------------------------- serialisasi

function sparseData(n: AppNode): Raw {
  const def = defaultData(n)
  const keep = IDENTITY[n.type] ?? []
  const out: Raw = {}
  for (const [k, v] of Object.entries(n.data as Raw)) {
    if (v === undefined) continue
    if (keep.includes(k) || !(k in def) || !deepEqual(v, def[k])) out[k] = v
  }
  return out
}

function serializeNode(n: AppNode): Raw {
  const out: Raw = { id: n.id, type: n.type, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) } }
  const def = defaultSize(n)
  if (n.width !== undefined && n.width !== def.width) out.width = Math.round(n.width)
  // lebar yang disimpan bisa mengubah tinggi default (teks dibungkus)
  const defH = defaultSize(n, n.width).height
  if (!CONTENT_SIZED.has(n.type) && n.height !== undefined && n.height !== defH) out.height = Math.round(n.height)
  const data = sparseData(n)
  if (Object.keys(data).length) out.data = data
  return out
}

function serializeEdge(e: AppEdge): Raw {
  const out: Raw = { id: e.id, source: e.source, target: e.target }
  if (e.sourceHandle) out.sourceHandle = e.sourceHandle
  if (e.targetHandle) out.targetHandle = e.targetHandle
  if (e.type && e.type !== 'floating') out.type = e.type
  if (typeof e.label === 'string') out.label = e.label
  const data: Raw = {}
  for (const [k, v] of Object.entries((e.data ?? {}) as Raw)) {
    if (v === undefined) continue
    if (k in DEFAULT_EDGE_STYLE && deepEqual(v, DEFAULT_EDGE_STYLE[k as keyof typeof DEFAULT_EDGE_STYLE])) continue
    data[k] = v
  }
  if (Object.keys(data).length) out.data = data
  return out
}

export function serializeCanvas(c: Canvas): string {
  const file: CanvasFile = { specsight: 1, name: c.name, nodes: c.nodes.map(serializeNode), edges: c.edges.map(serializeEdge) }
  return JSON.stringify(file, null, 2) + '\n'
}

// ---------------------------------------------------------------- parse

/** Offset karakter pertama yang membuat JSON tidak valid (pesan JSON.parse tidak selalu menyebut posisi). */
function jsonErrorOffset(t: string): number {
  let i = 0
  const fail = (): never => { throw i }
  const ws = () => { while (i < t.length && ' \t\n\r'.includes(t[i])) i++ }
  const str = () => {
    i++
    while (i < t.length && t[i] !== '"') { if (t[i] === '\\') i++; else if (t[i] < ' ') fail(); i++ }
    if (i >= t.length) fail()
    i++
  }
  const value = (): void => {
    ws()
    const c = t[i]
    if (c === '{') {
      i++; ws()
      if (t[i] === '}') { i++; return }
      for (;;) {
        ws(); if (t[i] !== '"') fail(); str(); ws()
        if (t[i] !== ':') fail()
        i++; value(); ws()
        if (t[i] === ',') { i++; continue }
        if (t[i] === '}') { i++; return }
        fail()
      }
    }
    if (c === '[') {
      i++; ws()
      if (t[i] === ']') { i++; return }
      for (;;) {
        value(); ws()
        if (t[i] === ',') { i++; continue }
        if (t[i] === ']') { i++; return }
        fail()
      }
    }
    if (c === '"') { str(); return }
    const m = /^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(t.slice(i))
    if (!m) fail()
    i += m![0].length
  }
  try { value(); ws(); if (i < t.length) fail(); return t.length } catch (e) { return typeof e === 'number' ? e : t.length }
}

export function parseCanvasText(text: string): { ok: true; raw: unknown } | { ok: false; error: string; line: number; column: number } {
  try {
    return { ok: true, raw: JSON.parse(text) }
  } catch (e) {
    const before = text.slice(0, jsonErrorOffset(text)).split('\n')
    const error = (e as Error).message.replace(/\s*\(line \d+ column \d+\)/, '').replace(/,\s*(?:\.\.\.)?"[\s\S]*" is not valid JSON$/, '')
    return { ok: false, error, line: before.length, column: before.at(-1)!.length + 1 }
  }
}

export type { SequenceData }
