/**
 * Frames/groups & containers — pure logic (no React/store) so it is easy to test.
 * Container = frame (members in `data.members`) or swimlane/pool (members per lane in `data.lanes[].members`).
 * Membership is explicit (direct members; containers may be nested).
 */
import type { AppNode, FrameNodeT, SwimlaneNodeT } from '../types'
import { makeNode, nodeSize } from './nodeFactory'
import { uid } from './id'
import { isSwimlane, laneAt, poolMembers } from './swimlane'

export const isFrame = (n: AppNode): n is FrameNodeT => n.type === 'frame'
export const isContainer = (n: AppNode): n is FrameNodeT | SwimlaneNodeT => n.type === 'frame' || n.type === 'swimlane'
export const membersOf = (n: AppNode): string[] => (isFrame(n) ? n.data.members : isSwimlane(n) ? poolMembers(n) : [])
export const FRAME_PAD = { side: 28, top: 48, bottom: 28 }

type Rect = { x: number; y: number; w: number; h: number }
export const rectOf = (n: AppNode): Rect => { const s = nodeSize(n); return { x: n.position.x, y: n.position.y, w: s.width, h: s.height } }
const inside = (p: { x: number; y: number }, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const area = (r: Rect) => r.w * r.h

/** child id → id of the direct parent container (only nodes that still exist). */
export function parentMap(nodes: AppNode[]): Map<string, string> {
  const ids = new Set(nodes.map((n) => n.id))
  const out = new Map<string, string>()
  for (const f of nodes) if (isContainer(f)) for (const m of membersOf(f)) if (ids.has(m) && m !== f.id && !out.has(m)) out.set(m, f.id)
  return out
}

/** All descendants of a container (members, members of member containers, …). Safe against cycles. */
export function descendants(frameId: string, nodes: AppNode[]): Set<string> {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out = new Set<string>()
  const stack = [frameId]
  while (stack.length) {
    const f = byId.get(stack.pop()!)
    if (!f || !isContainer(f)) continue
    for (const m of membersOf(f)) if (byId.has(m) && m !== frameId && !out.has(m)) { out.add(m); stack.push(m) }
  }
  return out
}

/** Smallest container containing the node's center (excluding itself & its descendants). */
export function frameAt(nodes: AppNode[], node: AppNode): FrameNodeT | SwimlaneNodeT | null {
  const c = center(rectOf(node))
  const own = isContainer(node) ? descendants(node.id, nodes) : new Set<string>()
  const size = area(rectOf(node))
  let best: FrameNodeT | SwimlaneNodeT | null = null
  for (const f of nodes) {
    if (!isContainer(f) || f.id === node.id || own.has(f.id)) continue
    const r = rectOf(f)
    if (area(r) <= size || !inside(c, r)) continue
    if (!best || area(r) < area(rectOf(best))) best = f
  }
  return best
}

/** Lane the node belongs to within the pool (null if not a member). */
const laneOfMember = (pool: SwimlaneNodeT, id: string) => pool.data.lanes.find((l) => l.members.includes(id))?.id ?? null

export type Target = { container: string | null; lane: string | null }
/** Move ids to the target container/lane (removing them from the old one). */
export function applyTargets(nodes: AppNode[], targets: Map<string, Target>): AppNode[] {
  if (!targets.size) return nodes
  return nodes.map((n) => {
    if (isFrame(n)) {
      let members = n.data.members.filter((m) => !targets.has(m) || targets.get(m)!.container === n.id)
      for (const [id, t] of targets) if (t.container === n.id && !members.includes(id)) members = [...members, id]
      return members.length === n.data.members.length && members.every((m, i) => m === n.data.members[i]) ? n : { ...n, data: { ...n.data, members } }
    }
    if (isSwimlane(n)) {
      let changed = false
      const lanes = n.data.lanes.map((l) => {
        let members = l.members.filter((m) => { const t = targets.get(m); const keep = !t || (t.container === n.id && t.lane === l.id); if (!keep) changed = true; return keep })
        for (const [id, t] of targets) if (t.container === n.id && t.lane === l.id && !members.includes(id)) { members = [...members, id]; changed = true }
        return { ...l, members }
      })
      return changed ? { ...n, data: { ...n.data, lanes } } : n
    }
    return n
  })
}

/** Target for one node based on its position: smallest container + lane (if a pool). */
function targetFor(nodes: AppNode[], n: AppNode): Target {
  const f = frameAt(nodes, n)
  if (!f) return { container: null, lane: null }
  return { container: f.id, lane: isSwimlane(f) ? laneAt(f, center(rectOf(n)))?.id ?? null : null }
}

/** After nodes are dropped: move their membership to the container/lane they landed in (or detach). */
export function reassignDropped(nodes: AppNode[], droppedIds: Iterable<string>): AppNode[] {
  const dropped = new Set(droppedIds)
  const parents = parentMap(nodes)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const targets = new Map<string, Target>()
  for (const n of nodes) {
    if (!dropped.has(n.id) || n.type === 'arrow') continue
    // members of a container dragged along with it stay in that container
    const p = parents.get(n.id)
    if (p && dropped.has(p)) continue
    const t = targetFor(nodes, n)
    const pn = p ? byId.get(p) : undefined
    const curLane = pn && isSwimlane(pn) ? laneOfMember(pn, n.id) : null
    if (t.container !== (p ?? null) || t.lane !== curLane) targets.set(n.id, t)
  }
  return applyTargets(nodes, targets)
}

/** Bounding box of several nodes + frame padding. */
export function frameBoundsFor(nodes: AppNode[]): Rect {
  const rs = nodes.map(rectOf)
  const x1 = Math.min(...rs.map((r) => r.x)), y1 = Math.min(...rs.map((r) => r.y))
  const x2 = Math.max(...rs.map((r) => r.x + r.w)), y2 = Math.max(...rs.map((r) => r.y + r.h))
  return { x: x1 - FRAME_PAD.side, y: y1 - FRAME_PAD.top, w: x2 - x1 + FRAME_PAD.side * 2, h: y2 - y1 + FRAME_PAD.top + FRAME_PAD.bottom }
}

function ancestors(id: string, parents: Map<string, string>): Set<string> {
  const out = new Set<string>()
  let p = parents.get(id)
  while (p && !out.has(p)) { out.add(p); p = parents.get(p) }
  return out
}

/**
 * Wrap nodes in a new frame. Members = selected nodes minus those whose parent is also selected.
 * If all members come from the same container, the new frame becomes a member of that container.
 */
export function groupNodes(nodes: AppNode[], ids: string[], opts: { title?: string; color?: string; id?: string } = {}): { nodes: AppNode[]; frame: FrameNodeT } | null {
  const want = new Set(ids)
  const parents = parentMap(nodes)
  const top = nodes.filter((n) => want.has(n.id) && n.type !== 'arrow' && ![...ancestors(n.id, parents)].some((a) => want.has(a)))
  if (!top.length) return null
  const all = top.flatMap((n) => [n, ...(isContainer(n) ? nodes.filter((m) => descendants(n.id, nodes).has(m.id)) : [])])
  const b = frameBoundsFor(all)
  const frame = makeNode({ kind: 'frame', title: opts.title, color: opts.color, members: top.map((n) => n.id), width: b.w, height: b.h }, { x: b.x, y: b.y }, opts.id ?? uid('f')) as FrameNodeT
  const commonParent = new Set(top.map((n) => parents.get(n.id) ?? null))
  const host = commonParent.size === 1 ? [...commonParent][0] : null
  const targets = new Map<string, Target>(top.map((n) => [n.id, { container: frame.id, lane: null }]))
  const hostNode = host ? nodes.find((n) => n.id === host) : undefined
  if (hostNode) targets.set(frame.id, { container: host, lane: isSwimlane(hostNode) ? laneAt(hostNode, center(rectOf(frame)))?.id ?? null : null })
  // the new frame is not in the array yet when targets are applied to other containers → add it, then apply
  const next = applyTargets([frame, ...nodes], targets).map((n) => (n.id === frame.id ? frame : n))
  return { nodes: next, frame }
}

/** Delete frames without deleting their contents; members move up to the parent container (lane by position if a pool). */
export function ungroup(nodes: AppNode[], frameIds: string[]): AppNode[] {
  const drop = new Set(frameIds)
  const parents = parentMap(nodes)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const targets = new Map<string, Target>()
  for (const id of drop) {
    const f = byId.get(id)
    if (!f || !isContainer(f)) continue
    let host = parents.get(id)
    while (host && drop.has(host)) host = parents.get(host)
    const h = host ? byId.get(host) : undefined
    for (const m of membersOf(f)) {
      if (drop.has(m) || !byId.has(m)) continue
      targets.set(m, { container: host ?? null, lane: h && isSwimlane(h) ? laneAt(h, center(rectOf(byId.get(m)!)))?.id ?? null : null })
    }
  }
  // deleted frames are also removed from their parent's member list
  for (const id of drop) targets.set(id, { container: null, lane: null })
  return applyTargets(nodes.filter((n) => !drop.has(n.id)), targets)
}

/** Render order: containers first (large → small) so they sit behind their contents. */
export function frameFirst(nodes: AppNode[]): AppNode[] {
  const frames = nodes.filter(isContainer)
  if (!frames.length) return nodes
  return [...frames.sort((a, b) => area(rectOf(b)) - area(rectOf(a))), ...nodes.filter((n) => !isContainer(n))]
}

/** Remap member ids after copy/paste; members that were not copied are dropped. */
export function remapMembers(nodes: AppNode[], map: Map<string, string>): AppNode[] {
  const remap = (ms: string[]) => ms.filter((m) => map.has(m)).map((m) => map.get(m)!)
  return nodes.map((n) =>
    isFrame(n) ? { ...n, data: { ...n.data, members: remap(n.data.members) } }
    : isSwimlane(n) ? { ...n, data: { ...n.data, lanes: n.data.lanes.map((l) => ({ ...l, id: `${n.id}_${l.id.split('_').pop()}`, members: remap(l.members) })) } }
    : n)
}
