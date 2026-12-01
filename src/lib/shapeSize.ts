/**
 * Default size of a flowchart shape that fits its label, for shapes written without width/height.
 * The browser has no fixed text metrics outside the DOM (the check script runs in Node), so the label is
 * estimated: 13px Inter semibold averages 6.4–7.9px per character, 7.6 errs on the roomy side.
 * Never smaller than the shape's default size; width is capped so long labels wrap instead.
 */
import { SHAPES, type ShapeKind } from '../../shared/shapeKinds'

const CHAR_W = 7.6
const LINE_H = 16.25
const MAX_W = 360
const FIXED: ReadonlySet<ShapeKind> = new Set(['connector', 'offpage'])

export function shapeSize(kind: ShapeKind, label: string, width?: number): { width: number; height: number } {
  const def = SHAPES[kind] ?? SHAPES.process
  if (FIXED.has(kind)) return { width: width ?? def.width, height: def.height }
  const [t, r, b, l] = def.inset
  const lines = label.split('\n')
  const longest = Math.max(...lines.map((s) => s.length)) * CHAR_W
  const w = width ?? Math.max(def.width, Math.min(MAX_W, Math.ceil((longest / (1 - l - r) + 4) / 10) * 10))
  const avail = w * (1 - l - r)
  const rows = lines.reduce((n, s) => n + Math.max(1, Math.ceil((s.length * CHAR_W) / avail)), 0)
  const h = Math.max(def.height, Math.ceil((rows * LINE_H / (1 - t - b) + 4) / 2) * 2)
  return { width: w, height: h }
}
