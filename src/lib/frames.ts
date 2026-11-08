/**
 * Frame/grup & container — logika murni (tanpa React/store) supaya mudah diuji.
 * Container = frame (anggota di `data.members`) atau swimlane/pool (anggota per lajur di `data.lanes[].members`).
 * Keanggotaan bersifat eksplisit (anggota langsung; container boleh bersarang).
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

/** id anak → id container induk langsung (hanya node yang masih ada). */
export function parentMap(nodes: AppNode[]): Map<string, string> {
  const ids = new Set(nodes.map((n) => n.id))
  const out = new Map<string, string>()
  for (const f of nodes) if (isContainer(f)) for (const m of membersOf(f)) if (ids.has(m) && m !== f.id && !out.has(m)) out.set(m, f.id)
  return out
}

/** Semua keturunan container (anggota, anggota dari container anggota, …). Aman terhadap siklus. */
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

/** Container terkecil yang memuat titik tengah node (tidak termasuk dirinya & keturunannya). */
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

/** Lajur tempat node berada di dalam pool (null bila bukan anggota). */
const laneOfMember = (pool: SwimlaneNodeT, id: string) => pool.data.lanes.find((l) => l.members.includes(id))?.id ?? null

export type Target = { container: string | null; lane: string | null }
/** Pindahkan id ke container/lajur tujuan (hapus dari tempat lama). */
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

/** Tujuan untuk satu node menurut posisinya: container terkecil + lajur (bila pool). */
function targetFor(nodes: AppNode[], n: AppNode): Target {
  const f = frameAt(nodes, n)
  if (!f) return { container: null, lane: null }
  return { container: f.id, lane: isSwimlane(f) ? laneAt(f, center(rectOf(n)))?.id ?? null : null }
}

/** Setelah node di-drop: pindahkan keanggotaannya ke container/lajur tempat ia mendarat (atau lepas). */
export function reassignDropped(nodes: AppNode[], droppedIds: Iterable<string>): AppNode[] {
  const dropped = new Set(droppedIds)
  const parents = parentMap(nodes)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const targets = new Map<string, Target>()
  for (const n of nodes) {
    if (!dropped.has(n.id) || n.type === 'arrow') continue
    // anggota dari container yang ikut di-drag bersama tetap di container itu
    const p = parents.get(n.id)
    if (p && dropped.has(p)) continue
    const t = targetFor(nodes, n)
    const pn = p ? byId.get(p) : undefined
    const curLane = pn && isSwimlane(pn) ? laneOfMember(pn, n.id) : null
    if (t.container !== (p ?? null) || t.lane !== curLane) targets.set(n.id, t)
  }
  return applyTargets(nodes, targets)
}

/** Kotak pembungkus beberapa node + padding frame. */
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
 * Bungkus node dengan frame baru. Anggota = node yang dipilih minus yang induknya juga dipilih.
 * Jika semua anggota berasal dari container yang sama, frame baru menjadi anggota container itu.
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
  // frame baru belum ada di array saat target diterapkan ke container lain → tambahkan lalu terapkan
  const next = applyTargets([frame, ...nodes], targets).map((n) => (n.id === frame.id ? frame : n))
  return { nodes: next, frame }
}

/** Hapus frame tanpa menghapus isinya; anggota naik ke container induknya (lajur menurut posisi bila pool). */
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
  // frame yang dihapus juga keluar dari daftar anggota induknya
  for (const id of drop) targets.set(id, { container: null, lane: null })
  return applyTargets(nodes.filter((n) => !drop.has(n.id)), targets)
}

/** Urutan render: container dulu (besar → kecil) supaya berada di belakang isinya. */
export function frameFirst(nodes: AppNode[]): AppNode[] {
  const frames = nodes.filter(isContainer)
  if (!frames.length) return nodes
  return [...frames.sort((a, b) => area(rectOf(b)) - area(rectOf(a))), ...nodes.filter((n) => !isContainer(n))]
}

/** Ganti id anggota setelah copy/paste; anggota yang tidak ikut disalin dibuang. */
export function remapMembers(nodes: AppNode[], map: Map<string, string>): AppNode[] {
  const remap = (ms: string[]) => ms.filter((m) => map.has(m)).map((m) => map.get(m)!)
  return nodes.map((n) =>
    isFrame(n) ? { ...n, data: { ...n.data, members: remap(n.data.members) } }
    : isSwimlane(n) ? { ...n, data: { ...n.data, lanes: n.data.lanes.map((l) => ({ ...l, id: `${n.id}_${l.id.split('_').pop()}`, members: remap(l.members) })) } }
    : n)
}
