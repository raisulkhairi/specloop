import { z } from 'zod'
import { useDocStore } from '../store/useDocStore'
import { makeNode, nodeSize } from '../lib/nodeFactory'
import { parseSequence, serializeSequence, sequenceSize } from '../../shared/sequence'
import { importMermaid } from '../lib/importMermaid'
import { applyTargets, groupNodes, isFrame, ungroup, type Target } from '../lib/frames'
import { isSwimlane, LANE_HEAD } from '../lib/swimlane'
import { layoutPools } from '../lib/layout'
import { RELATION_STYLE } from '../lib/erdCanvas'
import { cid, tableSize } from '../../shared/erd'
import { POOL_TITLE_H } from '../lib/nodeFactory'
import { ALIGN_OPS, arrange, arrangeTargets, minFor } from '../lib/align'
import { autoLayout } from '../lib/layout'
import { uid } from '../lib/id'
import { treeSize } from '../lib/fileTree'
import { apiSize, HTTP_METHODS, makeResponse, prettyJson, statusText } from '../lib/apiContract'
import { DEFAULT_EDGE_STYLE, LANGUAGES, type ApiData, type AppEdge, type AppNode } from '../types'
import { SHAPE_KINDS } from '../../shared/shapeKinds'

const Lang = z.enum(LANGUAGES)
const Shape = z.enum(SHAPE_KINDS)
const Color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/)
const EdgeStyleFields = {
  line: z.enum(['step', 'straight', 'curve']).optional(),
  dashed: z.boolean().optional(),
  arrow: z.enum(['end', 'both', 'none']).optional(),
  color: Color.optional(),
  animated: z.boolean().optional(),
}
const pickStyle = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => k in EdgeStyleFields && v !== undefined))

const Text = z.union([z.string(), z.record(z.string(), z.unknown()), z.array(z.unknown())])
const ApiSpec = z.object({
  method: z.enum(HTTP_METHODS).optional(),
  url: z.string().optional(),
  description: z.string().optional(),
  headers: z.string().optional(),
  query: z.string().optional(),
  body: Text.optional(),
  responses: z.array(z.object({ status: z.number().int(), description: z.string().optional(), body: Text.optional() })).optional(),
})
/** body boleh dikirim AI sebagai objek JSON → disimpan sebagai teks rapi */
const asText = (v: unknown) => (v === undefined ? undefined : typeof v === 'string' ? prettyJson(v) : JSON.stringify(v, null, 2))
function apiPatch(a: z.infer<typeof ApiSpec>): Partial<ApiData> {
  const p: Partial<ApiData> = {}
  if (a.method) p.method = a.method
  if (a.url !== undefined) p.url = a.url
  if (a.description !== undefined) p.description = a.description
  if (a.headers !== undefined) p.headers = a.headers
  if (a.query !== undefined) p.query = a.query
  if (a.body !== undefined) p.body = asText(a.body)!
  if (a.responses) p.responses = a.responses.map((r) => makeResponse(r.status, asText(r.body) ?? '', r.description ?? statusText(r.status)))
  return p
}

const schemas = {
  get_canvas: z.object({}).passthrough(),
  add_nodes: z.object({
    nodes: z.array(z.object({
      id: z.string().min(1),
      type: z.enum(['shape', 'code', 'text', 'sticky', 'tree', 'api']),
      tree: z.string().optional(),
      api: ApiSpec.optional(),
      shape: Shape.optional(),
      label: z.string().optional(),
      title: z.string().optional(),
      code: z.string().optional(),
      language: Lang.optional(),
      color: Color.optional(),
      font_size: z.number().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
    })).min(1),
  }),
  update_nodes: z.object({
    updates: z.array(z.object({
      id: z.string(),
      label: z.string().optional(),
      title: z.string().optional(),
      code: z.string().optional(),
      language: Lang.optional(),
      shape: Shape.optional(),
      color: Color.optional(),
      font_size: z.number().optional(),
      tree: z.string().optional(),
      api: ApiSpec.optional(),
      x: z.number().optional(),
      y: z.number().optional(),
    })).min(1),
  }),
  delete_nodes: z.object({ ids: z.array(z.string()) }),
  connect_nodes: z.object({ edges: z.array(z.object({ source: z.string(), target: z.string(), label: z.string().optional(), ...EdgeStyleFields })).min(1) }),
  update_edges: z.object({ updates: z.array(z.object({ id: z.string(), label: z.string().optional(), ...EdgeStyleFields })).min(1) }),
  delete_edges: z.object({ ids: z.array(z.string()) }),
  add_sequence: z.object({ id: z.string().min(1), source: z.string().min(1), color: Color.optional(), x: z.number().optional(), y: z.number().optional() }),
  update_sequence: z.object({ id: z.string(), source: z.string().min(1), color: Color.optional() }),
  update_table: z.object({
    id: z.string(), name: z.string().optional(), color: Color.optional(),
    columns: z.array(z.object({ name: z.string().min(1), type: z.string().min(1), pk: z.boolean().optional(), fk: z.boolean().optional(), unique: z.boolean().optional(), nullable: z.boolean().optional() })).min(1).optional(),
  }),
  relate_tables: z.object({
    relations: z.array(z.object({
      from: z.string(), from_column: z.string().optional(), to: z.string(), to_column: z.string().optional(),
      cardinality: z.enum(['1-1', '1-n', 'n-1', 'n-n']).optional(), optional: z.boolean().optional(), label: z.string().optional(),
    })).min(1),
  }),
  add_swimlane: z.object({
    id: z.string().min(1), title: z.string().optional(), orientation: z.enum(['horizontal', 'vertical']).optional(), color: Color.optional(),
    lanes: z.array(z.object({ label: z.string(), nodes: z.array(z.string()) })).min(1), x: z.number().optional(), y: z.number().optional(),
  }),
  update_swimlane: z.object({
    id: z.string(), title: z.string().optional(), orientation: z.enum(['horizontal', 'vertical']).optional(), color: Color.optional(),
    lanes: z.array(z.object({ label: z.string(), nodes: z.array(z.string()) })).min(1).optional(),
  }),
  align_nodes: z.object({ ids: z.array(z.string()).min(2), mode: z.enum(ALIGN_OPS) }),
  group_nodes: z.object({ ids: z.array(z.string()).min(1), label: z.string().optional(), color: Color.optional(), id: z.string().optional() }),
  import_mermaid: z.object({ source: z.string().min(1), x: z.number().optional(), y: z.number().optional() }),
  auto_layout: z.object({ direction: z.enum(['TB', 'LR']).optional() }),
  clear_canvas: z.object({}).passthrough(),
}
export type ToolName = keyof typeof schemas

export type ToolOutcome = { ok: boolean; content: string; summary: string; changed: boolean }

const MAX_CODE = 6000

/** Ringkasan kanvas yang dikirim ke AI (get_canvas & <canvas_context>). */
export function describeCanvas(full = true) {
  const { nodes, edges } = useDocStore.getState()
  return {
    nodes: nodes.map((n) => {
      const base = { id: n.id, type: n.type, x: Math.round(n.position.x), y: Math.round(n.position.y), ...roundSize(n), ...(n.selected ? { selected: true } : {}) }
      switch (n.type) {
        case 'shape': return { ...base, shape: n.data.shape, label: n.data.label, color: n.data.color }
        case 'code': return { ...base, title: n.data.title, language: n.data.language, code: full ? clip(n.data.code) : `${n.data.code.split('\n').length} lines` }
        case 'text': return { ...base, label: n.data.text, color: n.data.color, font_size: n.data.fontSize }
        case 'sticky': return { ...base, label: n.data.text, color: n.data.color }
        case 'image': return { ...base, label: n.data.name, note: n.selected ? 'image content attached to this message' : 'select this image to let the assistant see it' }
        case 'api': return { ...base, title: n.data.title, color: n.data.color, api: { method: n.data.method, url: n.data.url, description: n.data.description, headers: n.data.headers, query: n.data.query, body: n.data.body, responses: n.data.responses.map(({ id: _id, ...r }) => r) } }
        case 'tree': return { ...base, title: n.data.title, color: n.data.color, tree: n.data.source }
        case 'table': return { ...base, label: n.data.name, color: n.data.color, columns: n.data.columns.map(({ id: _id, ...c }) => c) }
        case 'swimlane': return { ...base, label: n.data.title, color: n.data.color, orientation: n.data.orientation, lanes: n.data.lanes.map((l) => ({ label: l.label, contains: l.members.filter((m) => nodes.some((x) => x.id === m)) })) }
        case 'frame': return { ...base, label: n.data.title, color: n.data.color, contains: n.data.members.filter((m) => nodes.some((x) => x.id === m)) }
        case 'sequence': return { ...base, title: n.data.title, color: n.data.color, source: serializeSequence(n.data) }
        case 'arrow': return { ...base, note: 'free-standing arrow (not connected)', from: { x: Math.round(n.position.x + n.data.x1), y: Math.round(n.position.y + n.data.y1) }, to: { x: Math.round(n.position.x + n.data.x2), y: Math.round(n.position.y + n.data.y2) } }
      }
    }),
    edges: edges.map((e) => {
      // hanya gaya yang berbeda dari default, supaya ringkas
      const style = Object.fromEntries(Object.entries(e.data ?? {}).filter(([k, v]) => v !== DEFAULT_EDGE_STYLE[k as keyof typeof DEFAULT_EDGE_STYLE]))
      if (e.data?.relation) {
        // relasi ERD: kolom ditulis dengan nama (id kolom tidak berguna bagi AI)
        const col = (nodeId: string, c?: string) => { const n = nodes.find((x) => x.id === nodeId); return c && n?.type === 'table' ? n.data.columns.find((x) => x.id === c)?.name : undefined }
        return { id: e.id, source: e.source, target: e.target, ...(typeof e.label === 'string' && e.label ? { label: e.label } : {}), relation: { cardinality: e.data.relation, from_column: col(e.source, e.data.sourceColumn), to_column: col(e.target, e.data.targetColumn), ...(e.data.optional ? { optional: true } : {}) } }
      }
      return { id: e.id, source: e.source, target: e.target, ...(typeof e.label === 'string' && e.label ? { label: e.label } : {}), ...(Object.keys(style).length ? { style } : {}) }
    }),
  }
}
const clip = (s: string) => (s.length > MAX_CODE ? `${s.slice(0, MAX_CODE)}\n…(truncated, ${s.length} chars total)` : s)
const roundSize = (n: AppNode) => { const s = nodeSize(n); return { w: Math.round(s.width), h: Math.round(s.height) } }

export function canvasContext(): string {
  const full = describeCanvas(true)
  const json = JSON.stringify(full)
  const body = json.length < 12000 ? json : JSON.stringify(describeCanvas(false))
  const sel = full.nodes.filter((n) => n && 'selected' in n).map((n) => n!.id)
  return `<canvas_context>\nselected: ${sel.length ? sel.join(', ') : '(none)'}\n${body}\n</canvas_context>`
}

const plural = (n: number, w: string) => `${n} ${w}`

export function executeTool(name: string, rawInput: unknown): ToolOutcome {
  if (!(name in schemas)) return fail(`Unknown tool: ${name}`)
  const parsed = schemas[name as ToolName].safeParse(rawInput ?? {})
  if (!parsed.success) return fail(`Invalid input for ${name}: ${parsed.error.message}`)
  const st = useDocStore.getState()
  const input = parsed.data as never

  try {
    switch (name as ToolName) {
      case 'get_canvas': {
        const d = describeCanvas(true)
        return { ok: true, changed: false, content: JSON.stringify(d), summary: `Membaca kanvas (${plural(d.nodes.length, 'node')})` }
      }

      case 'add_nodes': {
        const { nodes: specs } = input as z.infer<typeof schemas.add_nodes>
        const existing = new Set(st.nodes.map((n) => n.id))
        const renamed: Record<string, string> = {}
        // node tanpa posisi diletakkan berjajar di bawah konten yang ada (auto_layout akan merapikan)
        const bottom = st.nodes.length ? Math.max(...st.nodes.map((n) => n.position.y + nodeSize(n).height)) + 120 : 0
        let cursorX = 0
        const created: AppNode[] = specs.map((s) => {
          let id = s.id.trim()
          if (existing.has(id)) { const nid = `${id}_${uid('').slice(1, 5)}`; renamed[id] = nid; id = nid }
          existing.add(id)
          const spec =
            s.type === 'shape' ? { kind: 'shape' as const, shape: s.shape ?? 'process', label: s.label, color: s.color }
            : s.type === 'code' ? { kind: 'code' as const, title: s.title ?? s.label, code: s.code, language: s.language, color: s.color }
            : s.type === 'text' ? { kind: 'text' as const, text: s.label, color: s.color, fontSize: s.font_size }
            : s.type === 'api' ? { kind: 'api' as const, data: { ...(s.title ?? s.label ? { title: s.title ?? s.label } : {}), ...(s.color ? { color: s.color } : {}), description: '', headers: '', query: '', body: '', responses: [], ...apiPatch(s.api ?? {}) } }
            : s.type === 'tree' ? { kind: 'tree' as const, title: s.title ?? s.label, source: s.tree, color: s.color }
            : { kind: 'sticky' as const, text: s.label, color: s.color }
          const n = makeNode(spec, { x: 0, y: 0 }, id)
          if (s.x !== undefined && s.y !== undefined) n.position = { x: s.x, y: s.y }
          else { n.position = { x: cursorX, y: bottom }; cursorX += (n.width ?? 200) + 60 }
          return n
        })
        st.setGraph([...st.nodes.map((n) => ({ ...n, selected: false })), ...created], st.edges)
        const counts = countBy(created.map((n) => (n.type === 'shape' ? n.data.shape : n.type)))
        return {
          ok: true, changed: true,
          content: JSON.stringify({ added: created.map((n) => n.id), ...(Object.keys(renamed).length ? { renamed_because_id_taken: renamed } : {}) }),
          summary: `Menambah ${plural(created.length, 'node')} · ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')}`,
        }
      }

      case 'update_nodes': {
        const { updates } = input as z.infer<typeof schemas.update_nodes>
        const byId = new Map(updates.map((u) => [u.id, u]))
        const missing = updates.filter((u) => !st.nodes.some((n) => n.id === u.id)).map((u) => u.id)
        const nodes = st.nodes.map((n) => {
          const u = byId.get(n.id)
          if (!u) return n
          const data: Record<string, unknown> = { ...n.data }
          if (u.color) data.color = u.color
          if (n.type === 'shape') { if (u.label !== undefined) data.label = u.label; if (u.shape) data.shape = u.shape }
          if (n.type === 'code') {
            if (u.code !== undefined) data.code = u.code
            if (u.language) data.language = u.language
            if (u.title ?? u.label) data.title = u.title ?? u.label
          }
          if (n.type === 'text') { if (u.label !== undefined) data.text = u.label; if (u.font_size) data.fontSize = u.font_size }
          if (n.type === 'sticky' && u.label !== undefined) data.text = u.label
          if (n.type === 'api') {
            if (u.title ?? u.label) data.title = u.title ?? u.label
            Object.assign(data, apiPatch(u.api ?? {}))
            const position = u.x !== undefined && u.y !== undefined ? { x: u.x, y: u.y } : n.position
            return { ...n, position, ...apiSize(data as ApiData, nodeSize(n).width), data } as AppNode
          }
          if (n.type === 'tree') {
            if (u.title ?? u.label) data.title = u.title ?? u.label
            if (u.tree !== undefined) data.source = u.tree
            const position = u.x !== undefined && u.y !== undefined ? { x: u.x, y: u.y } : n.position
            return { ...n, position, ...treeSize(data.source as string, nodeSize(n).width), data } as AppNode
          }
          if (n.type === 'image' && u.label !== undefined) data.name = u.label
          if ((n.type === 'frame' || n.type === 'swimlane') && u.label !== undefined) data.title = u.label
          if (n.type === 'sequence') { if (u.label !== undefined) data.title = u.label; return { ...n, position: u.x !== undefined && u.y !== undefined ? { x: u.x, y: u.y } : n.position, data } as AppNode }
          const position = u.x !== undefined && u.y !== undefined ? { x: u.x, y: u.y } : n.position
          return { ...n, position, data } as AppNode
        })
        st.setGraph(nodes, st.edges)
        const done = updates.length - missing.length
        return {
          ok: missing.length === 0 || done > 0, changed: done > 0,
          content: JSON.stringify({ updated: done, ...(missing.length ? { not_found: missing } : {}) }),
          summary: `Mengubah ${plural(done, 'node')}${missing.length ? ` (${missing.length} tidak ditemukan)` : ''}`,
        }
      }

      case 'delete_nodes': {
        const ids = new Set((input as z.infer<typeof schemas.delete_nodes>).ids)
        const before = st.nodes.length
        // frame dihapus tanpa isinya: anggotanya naik ke frame induk
        const kept = ungroup(st.nodes, st.nodes.filter((n) => ids.has(n.id) && isFrame(n)).map((n) => n.id))
        st.setGraph(kept.filter((n) => !ids.has(n.id)), st.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target)))
        const removed = before - useDocStore.getState().nodes.length
        return { ok: true, changed: removed > 0, content: JSON.stringify({ deleted: removed }), summary: `Menghapus ${plural(removed, 'node')}` }
      }

      case 'connect_nodes': {
        const { edges: specs } = input as z.infer<typeof schemas.connect_nodes>
        const ids = new Set(st.nodes.map((n) => n.id))
        const bad = specs.filter((e) => !ids.has(e.source) || !ids.has(e.target))
        const good = specs.filter((e) => ids.has(e.source) && ids.has(e.target))
        const created: AppEdge[] = good.map((e) => ({ id: uid('e'), source: e.source, target: e.target, label: e.label, type: 'floating', data: { ...DEFAULT_EDGE_STYLE, ...pickStyle(e) } }))
        st.setGraph(st.nodes, [...st.edges, ...created])
        return {
          ok: bad.length === 0 || created.length > 0, changed: created.length > 0,
          content: JSON.stringify({ connected: created.map((e) => e.id), ...(bad.length ? { failed_unknown_node: bad } : {}) }),
          summary: `Menghubungkan ${plural(created.length, 'panah')}${created.some((e) => e.label) ? ' · berlabel' : ''}`,
        }
      }

      case 'update_edges': {
        const { updates } = input as z.infer<typeof schemas.update_edges>
        const byId = new Map(updates.map((u) => [u.id, u]))
        const missing = updates.filter((u) => !st.edges.some((e) => e.id === u.id)).map((u) => u.id)
        st.setGraph(st.nodes, st.edges.map((e) => {
          const u = byId.get(e.id)
          if (!u) return e
          return { ...e, ...(u.label !== undefined ? { label: u.label } : {}), data: { ...DEFAULT_EDGE_STYLE, ...e.data, ...pickStyle(u) } }
        }))
        const done = updates.length - missing.length
        return {
          ok: done > 0, changed: done > 0,
          content: JSON.stringify({ updated: done, ...(missing.length ? { not_found: missing } : {}) }),
          summary: `Mengubah ${plural(done, 'panah')}`,
        }
      }

      case 'delete_edges': {
        const ids = new Set((input as z.infer<typeof schemas.delete_edges>).ids)
        const before = st.edges.length
        st.setGraph(st.nodes, st.edges.filter((e) => !ids.has(e.id)))
        const removed = before - useDocStore.getState().edges.length
        return { ok: true, changed: removed > 0, content: JSON.stringify({ deleted: removed }), summary: `Menghapus ${plural(removed, 'panah')}` }
      }

      case 'add_sequence': {
        const s = input as z.infer<typeof schemas.add_sequence>
        const r = parseSequence(s.source, { color: s.color })
        if (!r.ok) return fail(`Sequence source error at line ${r.line}: ${r.error}. Fix it and call add_sequence again.`)
        let id = s.id.trim()
        const renamed = st.nodes.some((n) => n.id === id) ? (id = `${id}_${uid('').slice(1, 5)}`) : null
        const bottom = st.nodes.length ? Math.max(...st.nodes.map((n) => n.position.y + nodeSize(n).height)) + 120 : 0
        const n = makeNode({ kind: 'sequence', data: r.data }, s.x !== undefined && s.y !== undefined ? { x: s.x, y: s.y } : { x: 0, y: bottom }, id)
        st.setGraph([...st.nodes.map((x) => ({ ...x, selected: false })), n], st.edges)
        return {
          ok: true, changed: true,
          content: JSON.stringify({ added: id, ...(renamed ? { renamed_because_id_taken: { [s.id]: id } } : {}), participants: r.data.participants.length, messages: r.data.messages.length }),
          summary: `Menambah sequence diagram · ${r.data.participants.length} participant, ${r.data.messages.length} pesan`,
        }
      }

      case 'update_sequence': {
        const s = input as z.infer<typeof schemas.update_sequence>
        const node = st.nodes.find((n) => n.id === s.id)
        if (!node || node.type !== 'sequence') return fail(`Sequence diagram "${s.id}" not found`)
        const r = parseSequence(s.source, { color: s.color ?? node.data.color })
        if (!r.ok) return fail(`Sequence source error at line ${r.line}: ${r.error}. Fix it and call update_sequence again.`)
        st.setGraph(st.nodes.map((n) => (n.id === s.id ? ({ ...n, ...sequenceSize(r.data), data: r.data } as AppNode) : n)), st.edges)
        return {
          ok: true, changed: true,
          content: JSON.stringify({ updated: s.id, participants: r.data.participants.length, messages: r.data.messages.length }),
          summary: `Mengubah sequence diagram · ${r.data.messages.length} pesan`,
        }
      }

      case 'update_table': {
        const s = input as z.infer<typeof schemas.update_table>
        const t = st.nodes.find((n) => n.id === s.id)
        if (!t || t.type !== 'table') return fail(`Table "${s.id}" not found`)
        const columns = s.columns
          ? s.columns.map((c) => { const old = t.data.columns.find((x) => x.name === c.name); return { id: old?.id ?? cid(), name: c.name, type: c.type, ...(c.pk ? { pk: true } : {}), ...(c.fk ? { fk: true } : {}), ...(c.unique ? { unique: true } : {}), ...(c.nullable ? { nullable: true } : {}) } })
          : t.data.columns
        const data = { ...t.data, ...(s.name ? { name: s.name } : {}), ...(s.color ? { color: s.color } : {}), columns }
        const kept = new Set(columns.map((c) => c.id))
        const edges = st.edges.filter((e) => !((e.source === t.id && e.data?.sourceColumn && !kept.has(e.data.sourceColumn)) || (e.target === t.id && e.data?.targetColumn && !kept.has(e.data.targetColumn))))
        st.setGraph(st.nodes.map((n) => (n.id === t.id ? ({ ...n, ...tableSize(data, nodeSize(n).width), data } as AppNode) : n)), edges)
        return {
          ok: true, changed: true,
          content: JSON.stringify({ updated: t.id, columns: columns.length, ...(edges.length < st.edges.length ? { removed_relations: st.edges.length - edges.length } : {}) }),
          summary: `Mengubah tabel ${data.name} · ${columns.length} kolom`,
        }
      }

      case 'relate_tables': {
        const { relations } = input as z.infer<typeof schemas.relate_tables>
        const tables = new Map(st.nodes.filter((n) => n.type === 'table').map((n) => [n.id, n]))
        const errors: string[] = []
        const fkCols = new Map<string, Set<string>>()
        const created: AppEdge[] = []
        for (const r of relations) {
          const s = tables.get(r.from), t = tables.get(r.to)
          if (!s || s.type !== 'table' || !t || t.type !== 'table') { errors.push(`${r.from} → ${r.to}: table not found`); continue }
          const sc = r.from_column ? s.data.columns.find((c) => c.name === r.from_column)?.id : undefined
          const tc = r.to_column ? t.data.columns.find((c) => c.name === r.to_column)?.id : undefined
          if (r.from_column && !sc) { errors.push(`${s.data.name}.${r.from_column}: column not found`); continue }
          if (r.to_column && !tc) { errors.push(`${t.data.name}.${r.to_column}: column not found`); continue }
          if (sc) fkCols.set(s.id, (fkCols.get(s.id) ?? new Set()).add(sc))
          created.push({
            id: uid('e'), source: s.id, target: t.id, type: 'floating', ...(r.label ? { label: r.label } : {}),
            data: { ...RELATION_STYLE, relation: r.cardinality ?? 'n-1', ...(sc ? { sourceColumn: sc } : {}), ...(tc ? { targetColumn: tc } : {}), ...(r.optional ? { optional: true } : {}) },
          })
        }
        const nodes = st.nodes.map((n) => (n.type === 'table' && fkCols.has(n.id) ? ({ ...n, data: { ...n.data, columns: n.data.columns.map((c) => (fkCols.get(n.id)!.has(c.id) && !c.pk ? { ...c, fk: true } : c)) } } as AppNode) : n))
        st.setGraph(nodes, [...st.edges, ...created])
        return {
          ok: created.length > 0 || errors.length === 0, changed: created.length > 0,
          content: JSON.stringify({ related: created.map((e) => e.id), ...(errors.length ? { errors } : {}) }),
          summary: `Menghubungkan ${created.length} relasi tabel${errors.length ? ` (${errors.length} gagal)` : ''}`,
        }
      }

      case 'add_swimlane': {
        const s = input as z.infer<typeof schemas.add_swimlane>
        const known = new Map(st.nodes.map((n) => [n.id, n]))
        let id = s.id.trim()
        if (known.has(id)) id = `${id}_${uid('').slice(1, 5)}`
        const { targets, missing } = laneTargets(s.lanes, (i) => `${id}_l${i + 1}`, id, known)
        const members = [...targets.keys()].map((m) => known.get(m)!)
        // pool diletakkan di sekitar anggotanya (layout pool merapikan isinya), atau di bawah konten
        const pos = s.x !== undefined && s.y !== undefined ? { x: s.x, y: s.y }
          : members.length ? { x: Math.min(...members.map((n) => n.position.x)) - LANE_HEAD - 32, y: Math.min(...members.map((n) => n.position.y)) - POOL_TITLE_H - 32 }
          : { x: 0, y: st.nodes.length ? Math.max(...st.nodes.map((n) => n.position.y + nodeSize(n).height)) + 120 : 0 }
        const pool = makeNode({ kind: 'swimlane', title: s.title, color: s.color, orientation: s.orientation, lanes: s.lanes.map((l) => l.label) }, pos, id)
        const next = layoutPools(applyTargets([pool, ...st.nodes.map((n) => ({ ...n, selected: false }) as AppNode)], targets), st.edges, [id])
        st.setGraph(next, st.edges)
        return {
          ok: true, changed: true,
          content: JSON.stringify({ added: id, lanes: s.lanes.map((l, i) => ({ id: `${id}_l${i + 1}`, label: l.label })), ...(missing.length ? { not_found: missing } : {}) }),
          summary: `Membuat swimlane "${s.title ?? 'Proses'}" · ${s.lanes.length} lajur, ${targets.size} node`,
        }
      }

      case 'update_swimlane': {
        const s = input as z.infer<typeof schemas.update_swimlane>
        const pool = st.nodes.find((n) => n.id === s.id)
        if (!pool || !isSwimlane(pool)) return fail(`Swimlane "${s.id}" not found`)
        let nodes = st.nodes.map((n) => (n.id === pool.id ? ({ ...pool, data: { ...pool.data, ...(s.title !== undefined ? { title: s.title } : {}), ...(s.color ? { color: s.color } : {}) } } as AppNode) : n))
        let missing: string[] = []
        if (s.lanes) {
          const known = new Map(nodes.map((n) => [n.id, n]))
          const lanes = s.lanes.map((l, i) => ({ id: pool.data.lanes[i]?.id ?? `${pool.id}_l${i + 1}_${uid('').slice(1, 4)}`, label: l.label, size: pool.data.lanes[i]?.size ?? 170, members: [] as string[] }))
          const r = laneTargets(s.lanes, (i) => lanes[i].id, pool.id, known)
          missing = r.missing
          // anggota lama yang tidak disebut lagi dilepas dari pool
          for (const m of pool.data.lanes.flatMap((l) => l.members)) if (!r.targets.has(m)) r.targets.set(m, { container: null, lane: null })
          nodes = applyTargets(nodes.map((n) => (n.id === pool.id ? ({ ...n, data: { ...(n.data as object), lanes } } as AppNode) : n)), r.targets)
        }
        const o = s.orientation
        if (o) nodes = nodes.map((n) => (n.id === pool.id && isSwimlane(n) ? ({ ...n, data: { ...n.data, orientation: o } } as AppNode) : n))
        nodes = layoutPools(nodes, st.edges, [pool.id])
        st.setGraph(nodes, st.edges)
        return {
          ok: true, changed: true,
          content: JSON.stringify({ updated: pool.id, ...(missing.length ? { not_found: missing } : {}) }),
          summary: `Mengubah swimlane "${s.title ?? pool.data.title}"`,
        }
      }

      case 'align_nodes': {
        const s = input as z.infer<typeof schemas.align_nodes>
        const known = new Set(st.nodes.map((n) => n.id))
        const missing = s.ids.filter((id) => !known.has(id))
        const used = arrangeTargets(st.nodes, s.ids).length
        if (used < minFor(s.mode)) return fail(`${s.mode} needs at least ${minFor(s.mode)} existing nodes (got ${used}${missing.length ? `; not found: ${missing.join(', ')}` : ''}). Members of a frame that is also listed move with the frame and don't count.`)
        const next = arrange(st.nodes, s.ids, s.mode)
        st.setGraph(next, st.edges)
        return {
          ok: true, changed: next !== st.nodes,
          content: JSON.stringify({ arranged: used, ...(missing.length ? { not_found: missing } : {}) }),
          summary: `${s.mode.startsWith('distribute') ? 'Menyamakan jarak' : 'Meratakan'} ${used} node`,
        }
      }

      case 'group_nodes': {
        const s = input as z.infer<typeof schemas.group_nodes>
        const known = new Set(st.nodes.map((n) => n.id))
        const missing = s.ids.filter((id) => !known.has(id))
        let id = s.id?.trim()
        if (id && known.has(id)) id = `${id}_${uid('').slice(1, 5)}`
        const r = groupNodes(st.nodes, s.ids.filter((x) => known.has(x)), { title: s.label, color: s.color, id })
        if (!r) return fail(`None of these nodes exist: ${s.ids.join(', ')}`)
        st.setGraph(r.nodes.map((n) => ({ ...n, selected: false }) as AppNode), st.edges)
        return {
          ok: true, changed: true,
          content: JSON.stringify({ frame: r.frame.id, members: r.frame.data.members, ...(missing.length ? { not_found: missing } : {}) }),
          summary: `Membuat grup "${r.frame.data.title}" · ${r.frame.data.members.length} anggota`,
        }
      }

      case 'import_mermaid': {
        const s = input as z.infer<typeof schemas.import_mermaid>
        const r = importMermaid(s.source, { snapshot: false, at: s.x !== undefined && s.y !== undefined ? { x: s.x, y: s.y } : undefined })
        if (!r.ok) return fail(`${r.error}. Fix the Mermaid source and call import_mermaid again.`)
        return {
          ok: true, changed: true,
          content: JSON.stringify({
            kind: r.kind, added: r.nodeIds, edges: r.edges,
            ...(Object.keys(r.renamed).length ? { renamed_because_id_taken: r.renamed } : {}),
            ...(r.warnings.length ? { warnings: r.warnings } : {}),
          }),
          summary: `Import Mermaid · ${r.summary}`,
        }
      }

      case 'auto_layout': {
        const dir = (input as z.infer<typeof schemas.auto_layout>).direction ?? 'TB'
        st.setGraph(autoLayout(st.nodes, st.edges, dir), st.edges)
        return { ok: true, changed: true, content: JSON.stringify({ ok: true }), summary: `Auto layout ${dir === 'TB' ? 'atas → bawah' : 'kiri → kanan'}` }
      }

      case 'clear_canvas': {
        st.setGraph([], [])
        return { ok: true, changed: true, content: JSON.stringify({ ok: true }), summary: 'Mengosongkan kanvas' }
      }
    }
  } catch (err) {
    return fail(`Tool ${name} gagal: ${(err as Error).message}`)
  }
  return fail(`Unhandled tool: ${name}`)
}

/** Node per lajur → target keanggotaan (node yang disebut di beberapa lajur masuk lajur pertama). */
function laneTargets(lanes: { label: string; nodes: string[] }[], laneId: (i: number) => string, poolId: string, known: Map<string, AppNode>) {
  const targets = new Map<string, Target>()
  const missing: string[] = []
  lanes.forEach((l, i) => l.nodes.forEach((m) => {
    const n = known.get(m)
    if (!n || n.id === poolId || n.type === 'arrow' || isSwimlane(n)) { if (!n) missing.push(m); return }
    if (!targets.has(m)) targets.set(m, { container: poolId, lane: laneId(i) })
  }))
  return { targets, missing }
}

function fail(msg: string): ToolOutcome {
  return { ok: false, changed: false, content: msg, summary: msg }
}
function countBy(xs: string[]) {
  return xs.reduce<Record<string, number>>((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {})
}

export const TOOL_LABEL: Record<string, string> = {
  get_canvas: 'Membaca kanvas', add_nodes: 'Menambah node', update_nodes: 'Mengubah node', delete_nodes: 'Menghapus node',
  connect_nodes: 'Menghubungkan node', update_edges: 'Mengubah panah', delete_edges: 'Menghapus panah', add_sequence: 'Membuat sequence diagram', import_mermaid: 'Import Mermaid', group_nodes: 'Membuat grup', align_nodes: 'Meratakan node', add_swimlane: 'Membuat swimlane', update_table: 'Mengubah tabel', relate_tables: 'Menghubungkan tabel', update_swimlane: 'Mengubah swimlane', update_sequence: 'Mengubah sequence diagram', auto_layout: 'Merapikan layout', clear_canvas: 'Mengosongkan kanvas',
}
