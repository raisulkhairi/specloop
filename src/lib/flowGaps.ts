/**
 * Gaps in a drawn flow, so a broken flow shows up as a `check` warning instead of looking finished:
 * - a decision with fewer than two outgoing edges (a branch is missing),
 * - in a flowchart (a canvas with a `terminal` shape): a step with no way out that is not an end
 *   (`terminal`) or a jump to another canvas (`offpage`), and a step nothing leads to (an `offpage` may also be
 *   where a flow continues from another canvas).
 * Canvases without a terminal (architecture, notes) are not flows: only decisions are checked there.
 */
import type { AppEdge, AppNode } from '../types'

export type FlowGap = { kind: 'decision' | 'dead-end' | 'unreachable'; id: string; label: string }

const ENDS = new Set(['terminal', 'offpage'])
const IGNORED = new Set(['annotation', 'connector', 'merge'])

export function findFlowGaps(nodes: AppNode[], edges: AppEdge[]): FlowGap[] {
  const outs = new Map<string, number>(), ins = new Map<string, number>()
  for (const e of edges) {
    if (e.source === e.target) continue
    outs.set(e.source, (outs.get(e.source) ?? 0) + 1)
    ins.set(e.target, (ins.get(e.target) ?? 0) + 1)
  }
  const shapes = nodes.filter((n): n is Extract<AppNode, { type: 'shape' }> => n.type === 'shape' && !IGNORED.has(n.data.shape))
  const flowchart = shapes.some((n) => n.data.shape === 'terminal')
  const out: FlowGap[] = []
  for (const n of shapes) {
    const label = n.data.label.split('\n')[0]
    const o = outs.get(n.id) ?? 0, i = ins.get(n.id) ?? 0
    if (n.data.shape === 'decision' && o < 2) out.push({ kind: 'decision', id: n.id, label })
    else if (flowchart && !ENDS.has(n.data.shape) && o === 0) out.push({ kind: 'dead-end', id: n.id, label })
    if (flowchart && !ENDS.has(n.data.shape) && i === 0) out.push({ kind: 'unreachable', id: n.id, label })
  }
  return out
}

export const MAX_EDGE_LABEL = 30
export const MAX_FAN_OUT = 4
export type Crowding = { kind: 'long-label'; id: string; label: string } | { kind: 'fan-out'; id: string; count: number }

/** Things that make a flow unreadable once laid out: long edge labels, and nodes with many outgoing edges. */
export function findCrowding(nodes: AppNode[], edges: AppEdge[]): Crowding[] {
  const out: Crowding[] = []
  for (const e of edges) if (typeof e.label === 'string' && e.label.trim().length > MAX_EDGE_LABEL) out.push({ kind: 'long-label', id: e.id, label: e.label.trim() })
  const ids = new Set(nodes.filter((n) => n.type === 'shape').map((n) => n.id))
  const fan = new Map<string, number>()
  for (const e of edges) if (ids.has(e.source)) fan.set(e.source, (fan.get(e.source) ?? 0) + 1)
  for (const [id, count] of fan) if (count > MAX_FAN_OUT) out.push({ kind: 'fan-out', id, count })
  return out
}
