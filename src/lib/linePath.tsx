import { getBezierPath, getSmoothStepPath, getStraightPath, Position } from '@xyflow/react'
import type { EdgeStyle, LineKind } from '../types'

type Pt = { x: number; y: number; pos: Position }

/** SVG path for a line type; returns [path, labelX, labelY]. */
export function linePath(line: LineKind, a: Pt, b: Pt): [string, number, number] {
  const args = { sourceX: a.x, sourceY: a.y, sourcePosition: a.pos, targetX: b.x, targetY: b.y, targetPosition: b.pos }
  if (line === 'straight') { const [p, x, y] = getStraightPath(args); return [p, x, y] }
  if (line === 'curve') { const [p, x, y] = getBezierPath({ ...args, curvature: 0.35 }); return [p, x, y] }
  const [p, x, y] = getSmoothStepPath({ ...args, borderRadius: 12, offset: 24 })
  return [p, x, y]
}

/** Exit sides for a free arrow based on the dominant direction. */
export function freePositions(x1: number, y1: number, x2: number, y2: number): [Position, Position] {
  const dx = x2 - x1, dy = y2 - y1
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? [Position.Right, Position.Left] : [Position.Left, Position.Right]
  return dy >= 0 ? [Position.Bottom, Position.Top] : [Position.Top, Position.Bottom]
}

/** Stroke & marker attributes for a line style. */
export function strokeProps(style: EdgeStyle, markerId: string) {
  return {
    style: { stroke: style.color, strokeWidth: 2, strokeDasharray: style.dashed || style.animated ? '7 5' : undefined },
    className: style.animated ? 'flow-animated' : undefined,
    markerEnd: style.arrow !== 'none' ? `url(#${markerId})` : undefined,
    markerStart: style.arrow === 'both' ? `url(#${markerId})` : undefined,
  }
}

export function ArrowMarker({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <marker id={id} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill={color} />
      </marker>
    </defs>
  )
}
