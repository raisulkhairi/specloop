/**
 * Manually shift segments of an elbow line (like draw.io): the user drags a segment perpendicular to its direction.
 * The result is stored as absolute bend points (`waypoints`, without the endpoints). The endpoints still come from the router
 * (side & port can change when a node is moved) and are joined to the waypoints orthogonally.
 * Pure (no React/DOM) so it can be tested.
 */
import type { Pt, Side } from './router'

/** length of the short stub leaving the port perpendicularly before the line bends */
const STUB = 20
/** segments shorter than this get no handle */
export const MIN_HANDLE_SEG = 24

const horizontal = (a: Pt, b: Pt) => Math.abs(a.y - b.y) < 0.5
const vertical = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < 0.5
const round = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) })

export type SegmentHandle = { index: number; mid: Pt; axis: 'x' | 'y' }

/** Segments that can be shifted: orthogonal & long enough. axis = shift axis ('y' for horizontal segments). */
export function segmentHandles(pts: Pt[]): SegmentHandle[] {
  const out: SegmentHandle[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]
    const h = horizontal(a, b), v = vertical(a, b)
    if (h === v) continue // diagonal or duplicate point
    if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_HANDLE_SEG) continue
    out.push({ index: i, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, axis: h ? 'y' : 'x' })
  }
  return out
}

/** point on segment a→b at distance `d` from a (max. one third of the segment length) */
const along = (a: Pt, b: Pt, d: number): Pt => {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const t = Math.min(d, len / 3) / len
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/**
 * Shift segment `index` of polyline `pts` (including endpoints) by `delta` along its perpendicular axis.
 * A segment attached to a port gets a short stub first so the arrow end stays on its port.
 * Returns the new waypoints (without the endpoints).
 */
export function moveSegment(pts: Pt[], index: number, delta: number): Pt[] {
  const a = pts[index], b = pts[index + 1]
  if (!a || !b) return pts.slice(1, -1).map(round)
  const axis: 'x' | 'y' = horizontal(a, b) ? 'y' : 'x'
  const p = pts.map((q) => ({ ...q }))
  let k = index
  if (k === 0) {
    const s = along(p[0], p[1], STUB)
    p.splice(1, 0, s, { ...s })
    k = 2
  }
  if (k + 1 === p.length - 1) {
    const s = along(p[p.length - 1], p[p.length - 2], STUB)
    p.splice(p.length - 1, 0, s, { ...s })
  }
  p[k][axis] += delta
  p[k + 1][axis] += delta
  return simplifyOrtho(p).slice(1, -1).map(round)
}

/** remove duplicate points & points in the middle of a straight line */
function simplifyOrtho(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const q of pts) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.x - q.x) < 0.5 && Math.abs(last.y - q.y) < 0.5) continue
    out.push(q)
    while (out.length >= 3) {
      const [x, y, z] = out.slice(-3)
      if (!((vertical(x, y) && vertical(y, z)) || (horizontal(x, y) && horizontal(y, z)))) break
      out.splice(out.length - 2, 1)
    }
  }
  return out
}

const isHoriz = (s: Side) => s === 'left' || s === 'right'
/** connecting corner a→b; hFirst = horizontal first, then vertical */
const corner = (a: Pt, b: Pt, hFirst: boolean): Pt[] =>
  horizontal(a, b) || vertical(a, b) ? [] : [hFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y }]

/**
 * Full polyline from source port `ps` (side `ss`) through `waypoints` to target port `pt` (side `ts`).
 * If a port shifts (node moved) so it no longer lines up with a waypoint, a corner is inserted to keep it orthogonal.
 */
export function manualPoints(ps: Pt, ss: Side, waypoints: Pt[], pt: Pt, ts: Side): Pt[] {
  if (!waypoints.length) return [ps, ...corner(ps, pt, isHoriz(ss)), pt]
  const first = waypoints[0], last = waypoints[waypoints.length - 1]
  return simplifyOrtho([ps, ...corner(ps, first, isHoriz(ss)), ...waypoints, ...corner(last, pt, !isHoriz(ts)), pt])
}
