/**
 * Crow's foot notation for ERD relation ends. Pure: used by FloatingEdge (canvas) and svgExport.
 * `tip` = attachment point on the table edge, `into` = direction into the table (see sideDir).
 *   one (mandatory)     →  ||        one (optional)        →  o|
 *   many (mandatory)    →  |<        many (optional)       →  o<
 */
import { isManyEnd, type Cardinality } from '../../shared/erd'

type Pt = { x: number; y: number }
export type CrowEnd = { d: string; circle?: { cx: number; cy: number; r: number } }

const r2 = (n: number) => Math.round(n * 100) / 100

/** Direction into the node side (left side → points right). */
export const sideDir = (side: string): Pt =>
  side === 'left' ? { x: 1, y: 0 } : side === 'right' ? { x: -1, y: 0 } : side === 'top' ? { x: 0, y: 1 } : { x: 0, y: -1 }

export function crowFoot(tip: Pt, into: Pt, many: boolean, optional: boolean): CrowEnd {
  const u = { x: -into.x, y: -into.y } // away from the table, along the line
  const n = { x: -u.y, y: u.x } // perpendicular
  const at = (k: number, s = 0) => ({ x: tip.x + u.x * k + n.x * s, y: tip.y + u.y * k + n.y * s })
  const seg = (a: Pt, b: Pt) => `M${r2(a.x)} ${r2(a.y)}L${r2(b.x)} ${r2(b.y)}`
  const bar = (k: number) => seg(at(k, -6), at(k, 6))
  let d: string
  let circleAt: number | null = null
  if (many) {
    const b = at(13)
    d = seg(b, at(0, -7)) + seg(b, tip) + seg(b, at(0, 7))
    if (optional) circleAt = 19
    else d += bar(17)
  } else {
    d = bar(8)
    if (optional) circleAt = 15
    else d += bar(13)
  }
  const c = circleAt === null ? undefined : at(circleAt)
  return { d, ...(c ? { circle: { cx: r2(c.x), cy: r2(c.y), r: 4 } } : {}) }
}

/** Both relation ends: the source uses the cardinality's first character, the target its last character. */
export function relationEnds(card: Cardinality, optional: boolean, start: Pt, startInto: Pt, end: Pt, endInto: Pt): [CrowEnd, CrowEnd] {
  return [
    crowFoot(start, startInto, isManyEnd(card, 'source'), optional && isManyEnd(card, 'source')),
    crowFoot(end, endInto, isManyEnd(card, 'target'), false),
  ]
}
