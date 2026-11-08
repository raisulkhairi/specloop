import type { EdgeIn } from './router'
import { edgeStyleOf, type AppEdge, type AppNode } from '../types'
import { rowCenter } from '../../shared/erd'

/** Baris (y relatif) kolom di tabel, untuk relasi yang terikat ke kolom. */
function columnRow(nodes: AppNode[], nodeId: string, columnId: string | undefined): number | undefined {
  if (!columnId) return undefined
  const n = nodes.find((x) => x.id === nodeId)
  if (!n || n.type !== 'table') return undefined
  const i = n.data.columns.findIndex((c) => c.id === columnId)
  return i < 0 ? undefined : rowCenter(i)
}

export function toEdgeIn(e: AppEdge, nodes: AppNode[]): EdgeIn {
  return {
    id: e.id, source: e.source, target: e.target, line: edgeStyleOf(e.data).line,
    label: typeof e.label === 'string' ? e.label : undefined,
    sourceRow: columnRow(nodes, e.source, e.data?.sourceColumn),
    targetRow: columnRow(nodes, e.target, e.data?.targetColumn),
  }
}
