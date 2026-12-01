/**
 * Swimlane (pool + lanes) — geometry, lane operations, and layout inside the pool. Pure (no React/store).
 *
 * Horizontal: lanes stack downward, flow left → right, vertical lane titles in the left column.
 * Vertical:   lanes line up to the right, flow top → bottom, lane titles in the top row.
 */
import dagre from '@dagrejs/dagre'
import type { AppEdge, AppNode, Lane, SwimlaneNodeT } from '../types'
import { nodeSize, POOL_TITLE_H } from './nodeFactory'

export const LANE_HEAD = 44 // lane title column (horizontal) / row (vertical)
export const LANE_MIN = 80
const PAD = 32 // content padding from the lane edge
const GAP = 28 // gap between nodes stacked in the same lane

export const isSwimlane = (n: AppNode): n is SwimlaneNodeT => n.type === 'swimlane'

export type Band = { lane: Lane; index: number; x1: number; y1: number; x2: number; y2: number }

/** Band of each lane in canvas coordinates. The last lane fills the rest of the pool. */
export function laneBands(pool: SwimlaneNodeT): Band[] {
  const { width, height } = nodeSize(pool)
  const { x, y } = pool.position
  const horiz = pool.data.orientation === 'horizontal'
  const lanes = pool.data.lanes
  const total = horiz ? height - POOL_TITLE_H : width
  let cur = 0
  return lanes.map((lane, index) => {
    const size = index === lanes.length - 1 ? Math.max(LANE_MIN, total - cur) : lane.size
    const start = cur
    cur += size
    return horiz
      ? { lane, index, x1: x, x2: x + width, y1: y + POOL_TITLE_H + start, y2: y + POOL_TITLE_H + start + size }
      : { lane, index, x1: x + start, x2: x + start + size, y1: y, y2: y + height }
  })
}

/** Lane at a point (null outside the pool); a point on the title bar → nearest lane. */
export function laneAt(pool: SwimlaneNodeT, p: { x: number; y: number }): Lane | null {
  const bands = laneBands(pool)
  const { width, height } = nodeSize(pool)
  if (p.x < pool.position.x || p.x > pool.position.x + width || p.y < pool.position.y || p.y > pool.position.y + height) return null
  const horiz = pool.data.orientation === 'horizontal'
  const v = horiz ? p.y : p.x
  return (bands.find((b) => (horiz ? v >= b.y1 && v <= b.y2 : v >= b.x1 && v <= b.x2)) ?? bands[0])?.lane ?? null
}

/** All pool members (union of the lane members). */
export const poolMembers = (pool: SwimlaneNodeT) => pool.data.lanes.flatMap((l) => l.members)

const crossSize = (pool: SwimlaneNodeT) => { const s = nodeSize(pool); return pool.data.orientation === 'horizontal' ? s.height - POOL_TITLE_H : s.width }
const setCross = (pool: SwimlaneNodeT, v: number): Partial<SwimlaneNodeT> => (pool.data.orientation === 'horizontal' ? { height: v + POOL_TITLE_H } : { width: v })

/** Effective lane sizes (last lane = remainder). */
const effectiveSizes = (pool: SwimlaneNodeT) => laneBands(pool).map((b) => (pool.data.orientation === 'horizontal' ? b.y2 - b.y1 : b.x2 - b.x1))

/** Change the thickness of lane `index`; later lanes & their contents shift along, the pool grows/shrinks. */
export function resizeLane(nodes: AppNode[], poolId: string, index: number, size: number): AppNode[] {
  const pool = nodes.find((n) => n.id === poolId)
  if (!pool || !isSwimlane(pool) || !pool.data.lanes[index]) return nodes
  const sizes = effectiveSizes(pool)
  const next = Math.max(LANE_MIN, Math.round(size))
  const delta = next - sizes[index]
  if (!delta) return nodes
  const horiz = pool.data.orientation === 'horizontal'
  const shift = new Set(pool.data.lanes.slice(index + 1).flatMap((l) => l.members))
  return nodes.map((n) => {
    if (n.id === poolId) {
      const lanes = pool.data.lanes.map((l, i) => ({ ...l, size: i === index ? next : sizes[i] }))
      return { ...pool, ...setCross(pool, sizes.reduce((a, b) => a + b, 0) + delta), data: { ...pool.data, lanes } } as AppNode
    }
    if (!shift.has(n.id)) return n
    return { ...n, position: horiz ? { x: n.position.x, y: n.position.y + delta } : { x: n.position.x + delta, y: n.position.y } } as AppNode
  })
}

export function addLane(nodes: AppNode[], poolId: string, label: string, id: string): AppNode[] {
  return nodes.map((n) => {
    if (n.id !== poolId || !isSwimlane(n)) return n
    const sizes = effectiveSizes(n)
    const size = n.data.orientation === 'horizontal' ? 170 : 260
    const lanes = [...n.data.lanes.map((l, i) => ({ ...l, size: sizes[i] })), { id, label, size, members: [] }]
    return { ...n, ...setCross(n, crossSize(n) + size), data: { ...n.data, lanes } } as AppNode
  })
}

/** Delete a lane: later lanes & their contents shift to fill its place; the deleted lane's contents are released from the pool. */
export function removeLane(nodes: AppNode[], poolId: string, index: number): AppNode[] {
  const pool = nodes.find((n) => n.id === poolId)
  if (!pool || !isSwimlane(pool) || pool.data.lanes.length <= 1) return nodes
  const sizes = effectiveSizes(pool)
  const gone = sizes[index]
  const horiz = pool.data.orientation === 'horizontal'
  const shift = new Set(pool.data.lanes.slice(index + 1).flatMap((l) => l.members))
  return nodes.map((n) => {
    if (n.id === poolId) {
      const lanes = pool.data.lanes.map((l, i) => ({ ...l, size: sizes[i] })).filter((_, i) => i !== index)
      return { ...pool, ...setCross(pool, crossSize(pool) - gone), data: { ...pool.data, lanes } } as AppNode
    }
    if (!shift.has(n.id)) return n
    return { ...n, position: horiz ? { x: n.position.x, y: n.position.y - gone } : { x: n.position.x - gone, y: n.position.y } } as AppNode
  })
}

// ---------------------------------------------------------------- layout inside the pool

export type PoolLayout = {
  width: number
  height: number
  sizes: number[]
  /** member positions relative to the pool's top-left corner */
  positions: Map<string, { x: number; y: number }>
}

/**
 * Arrange pool members: flow direction from dagre (along the lanes), cross position locked to their lane.
 * Nodes in the same lane that collide on the flow axis are stacked as rows/columns.
 */
export function layoutPool(pool: SwimlaneNodeT, nodes: AppNode[], edges: AppEdge[], orientation = pool.data.orientation): PoolLayout {
  const horiz = orientation === 'horizontal'
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const laneOf = new Map<string, number>()
  pool.data.lanes.forEach((l, i) => l.members.forEach((m) => { if (byId.has(m) && byId.get(m)!.type !== 'arrow') laneOf.set(m, i) }))
  const ids = [...laneOf.keys()]
  const size = (id: string) => nodeSize(byId.get(id)!)

  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: horiz ? 'LR' : 'TB', nodesep: 40, ranksep: 70 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const id of ids) g.setNode(id, size(id))
  for (const e of edges) if (laneOf.has(e.source) && laneOf.has(e.target) && e.source !== e.target) g.setEdge(e.source, e.target)
  if (ids.length) dagre.layout(g)

  // flow axis (main) from dagre; cross axis arranged per lane
  const main = new Map(ids.map((id) => { const p = g.node(id), s = size(id); return [id, horiz ? p.x - s.width / 2 : p.y - s.height / 2] }))
  const mainLen = (id: string) => (horiz ? size(id).width : size(id).height)
  const crossLen = (id: string) => (horiz ? size(id).height : size(id).width)
  const minMain = ids.length ? Math.min(...ids.map((id) => main.get(id)!)) : 0
  const maxMain = ids.length ? Math.max(...ids.map((id) => main.get(id)! + mainLen(id))) : 0

  const rowsPerLane = pool.data.lanes.map((_, li) => {
    const members = ids.filter((id) => laneOf.get(id) === li)
      .sort((a, b) => { const pa = g.node(a), pb = g.node(b); return horiz ? pa.y - pb.y : pa.x - pb.x })
    const rows: { ids: string[]; end: number[]; thick: number }[] = []
    for (const id of members) {
      const s = main.get(id)!, e = s + mainLen(id)
      let row = rows.find((r) => r.ids.every((o, k) => e + GAP <= main.get(o)! || s >= r.end[k] + GAP))
      if (!row) { row = { ids: [], end: [], thick: 0 }; rows.push(row) }
      row.ids.push(id); row.end.push(e); row.thick = Math.max(row.thick, crossLen(id))
    }
    return rows
  })
  const sizes = rowsPerLane.map((rows, li) => {
    if (!rows.length) return Math.max(LANE_MIN, Math.min(pool.data.lanes[li].size, horiz ? 170 : 260))
    const content = rows.reduce((s, r) => s + r.thick, 0) + GAP * (rows.length - 1)
    return Math.max(horiz ? 140 : 220, content + PAD * 2)
  })

  const positions = new Map<string, { x: number; y: number }>()
  const mainStart = (horiz ? LANE_HEAD : POOL_TITLE_H + LANE_HEAD) + PAD
  let laneStart = horiz ? POOL_TITLE_H : 0
  rowsPerLane.forEach((rows, li) => {
    const content = rows.reduce((s, r) => s + r.thick, 0) + GAP * Math.max(0, rows.length - 1)
    let c = laneStart + (sizes[li] - content) / 2
    for (const r of rows) {
      for (const id of r.ids) {
        const m = mainStart + main.get(id)! - minMain
        const x = c + (r.thick - crossLen(id)) / 2
        positions.set(id, horiz ? { x: Math.round(m), y: Math.round(x) } : { x: Math.round(x), y: Math.round(m) })
      }
      c += r.thick + GAP
    }
    laneStart += sizes[li]
  })
  const lengthMain = Math.max(horiz ? 600 : 420, mainStart + (maxMain - minMain) + PAD)
  const totalCross = sizes.reduce((a, b) => a + b, 0)
  return horiz
    ? { width: Math.round(lengthMain), height: POOL_TITLE_H + totalCross, sizes, positions }
    : { width: totalCross, height: Math.round(lengthMain), sizes, positions }
}

/** Apply layoutPool to the nodes (pool stays at its current position). */
export function applyPoolLayout(nodes: AppNode[], edges: AppEdge[], poolId: string, orientation?: 'horizontal' | 'vertical'): AppNode[] {
  const pool = nodes.find((n) => n.id === poolId)
  if (!pool || !isSwimlane(pool)) return nodes
  const o = orientation ?? pool.data.orientation
  const L = layoutPool(pool, nodes, edges, o)
  return nodes.map((n) => {
    if (n.id === poolId) return { ...pool, width: L.width, height: L.height, data: { ...pool.data, orientation: o, lanes: pool.data.lanes.map((l, i) => ({ ...l, size: L.sizes[i] })) } } as AppNode
    const p = L.positions.get(n.id)
    return p ? ({ ...n, position: { x: pool.position.x + p.x, y: pool.position.y + p.y } } as AppNode) : n
  })
}

export type LaneSpec = { label: string; nodes: string[] }
