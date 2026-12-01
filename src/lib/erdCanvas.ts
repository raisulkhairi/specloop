/**
 * Canvas ↔ ERD model bridge (shared/erd.ts): read tables & relations from nodes/edges (for SQL),
 * and build table nodes + relation edges from parse results (for import).
 */
import type { AppEdge, AppNode, TableNodeT } from '../types'
import { DEFAULT_EDGE_STYLE } from '../types'
import { serializeSql, type ErdRelation, type ErdTable } from '../../shared/erd'
import { makeNode } from './nodeFactory'
import { uid } from './id'

export const isTable = (n: AppNode): n is TableNodeT => n.type === 'table'
/** Relation line style: elbow, no arrowhead (the ends are crow's feet). */
export const RELATION_STYLE = { ...DEFAULT_EDGE_STYLE, arrow: 'none' as const, color: '#7c8aa5' }

/** Tables & relations on the canvas (optionally: only certain tables + relations going out of them). */
export function canvasErd(nodes: AppNode[], edges: AppEdge[], only?: string[]): { tables: ErdTable[]; relations: ErdRelation[] } {
  const tables = nodes.filter(isTable).filter((n) => !only || only.includes(n.id))
  const byId = new Map(nodes.filter(isTable).map((n) => [n.id, n]))
  const colName = (n: TableNodeT, c?: string) => (c ? n.data.columns.find((x) => x.id === c)?.name : undefined)
  const relations: ErdRelation[] = []
  for (const e of edges) {
    const s = byId.get(e.source), t = byId.get(e.target)
    if (!s || !t || !e.data?.relation || (only && !only.includes(s.id))) continue
    relations.push({
      from: s.data.name, fromColumn: colName(s, e.data.sourceColumn), to: t.data.name, toColumn: colName(t, e.data.targetColumn),
      card: e.data.relation, ...(typeof e.label === 'string' && e.label ? { label: e.label } : {}), ...(e.data.optional ? { optional: true } : {}),
    })
  }
  return { tables: tables.map((n) => ({ name: n.data.name, columns: n.data.columns })), relations }
}

export const tableSql = (nodes: AppNode[], edges: AppEdge[], only?: string[]) => {
  const { tables, relations } = canvasErd(nodes, edges, only)
  return serializeSql(tables, relations)
}

/** Node id from a table name (snake_case, unique against `taken`). */
function tableId(name: string, taken: Set<string>) {
  const base = `tbl_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'table'}`
  let id = base
  while (taken.has(id)) id = `${base}_${uid('').slice(1, 4)}`
  taken.add(id)
  return id
}

/** Table nodes + relation edges from parse results. Position (0,0) — the caller lays them out. */
export function buildErd(tables: ErdTable[], relations: ErdRelation[], taken: Set<string>, color?: string): { nodes: TableNodeT[]; edges: AppEdge[]; ids: Map<string, string> } {
  const ids = new Map<string, string>()
  const nodes = tables.map((t) => {
    const id = tableId(t.name, taken)
    ids.set(t.name, id)
    return makeNode({ kind: 'table', name: t.name, columns: t.columns, color }, { x: 0, y: 0 }, id) as TableNodeT
  })
  const byName = new Map(nodes.map((n) => [n.data.name, n]))
  const colId = (table: string, col?: string) => (col ? byName.get(table)?.data.columns.find((c) => c.name === col)?.id : undefined)
  const edges: AppEdge[] = relations.filter((r) => ids.has(r.from) && ids.has(r.to)).map((r) => ({
    id: uid('e'), source: ids.get(r.from)!, target: ids.get(r.to)!, type: 'floating',
    ...(r.label ? { label: r.label } : {}),
    data: {
      ...RELATION_STYLE, relation: r.card,
      ...(colId(r.from, r.fromColumn) ? { sourceColumn: colId(r.from, r.fromColumn) } : {}),
      ...(colId(r.to, r.toColumn) ? { targetColumn: colId(r.to, r.toColumn) } : {}),
      ...(r.optional ? { optional: true, dashed: false } : {}),
    },
  }))
  return { nodes, edges, ids }
}
