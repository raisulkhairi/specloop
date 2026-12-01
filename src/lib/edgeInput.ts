import type { EdgeIn } from './router'
import { edgeStyleOf, type AppEdge, type AppNode } from '../types'
import { rowCenter } from '../../shared/erd'
import { responseRow } from './apiContract'

/** Row (relative y) of a table column, for relations bound to a column. */
function columnRow(nodes: AppNode[], nodeId: string, columnId: string | undefined): number | undefined {
  if (!columnId) return undefined
  const n = nodes.find((x) => x.id === nodeId)
  if (!n || n.type !== 'table') return undefined
  const i = n.data.columns.findIndex((c) => c.id === columnId)
  return i < 0 ? undefined : rowCenter(i)
}

/** Row (relative y) of a response status in an API contract, for arrows attached to a response. */
function apiResponseRow(nodes: AppNode[], nodeId: string, resId: string | undefined): number | undefined {
  if (!resId) return undefined
  const n = nodes.find((x) => x.id === nodeId)
  return n?.type === 'api' ? responseRow(n.data, resId) : undefined
}

export function toEdgeIn(e: AppEdge, nodes: AppNode[]): EdgeIn {
  return {
    id: e.id, source: e.source, target: e.target, line: edgeStyleOf(e.data).line,
    label: typeof e.label === 'string' ? e.label : undefined,
    sourceRow: columnRow(nodes, e.source, e.data?.sourceColumn) ?? apiResponseRow(nodes, e.source, e.data?.sourceResponse),
    targetRow: columnRow(nodes, e.target, e.data?.targetColumn) ?? apiResponseRow(nodes, e.target, e.data?.targetResponse),
    waypoints: e.data?.waypoints,
  }
}
