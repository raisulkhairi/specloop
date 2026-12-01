import { describe, expect, it } from 'vitest'
import { manualPoints, moveSegment, segmentHandles } from './edgeBend'
import { routeEdges } from './router'

const ortho = (pts: { x: number; y: number }[]) =>
  pts.every((p, i) => i === 0 || Math.abs(p.x - pts[i - 1].x) < 0.5 || Math.abs(p.y - pts[i - 1].y) < 0.5)

describe('segmentHandles', () => {
  it('gives handles to orthogonal segments that are long enough, with a perpendicular shift axis', () => {
    const h = segmentHandles([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 10 }, { x: 100, y: 200 }])
    expect(h.map((x) => [x.index, x.axis])).toEqual([[0, 'y'], [2, 'x']])
  })
})

describe('moveSegment', () => {
  it('shifts a middle segment without changing the endpoints', () => {
    // Z: right → down → right; the vertical segment is shifted 30 to the right
    const pts = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 100 }, { x: 200, y: 100 }]
    expect(moveSegment(pts, 1, 30)).toEqual([{ x: 80, y: 0 }, { x: 80, y: 100 }])
  })
  it('segment attached to a port: the end stays on the port, gets a short stub, then bends', () => {
    const pts = [{ x: 0, y: 0 }, { x: 200, y: 0 }] // straight horizontal line, shifted down 40
    const w = moveSegment(pts, 0, 40)
    const full = [pts[0], ...w, pts[1]]
    expect(ortho(full)).toBe(true)
    expect(full[0]).toEqual({ x: 0, y: 0 })
    expect(full.at(-1)).toEqual({ x: 200, y: 0 })
    expect(full.some((p) => p.y === 40)).toBe(true)
  })
})

describe('manualPoints', () => {
  it('stays orthogonal even when the port shifts after the node moves', () => {
    const pts = manualPoints({ x: 0, y: 13 }, 'right', [{ x: 80, y: 0 }, { x: 80, y: 100 }], { x: 200, y: 120 }, 'left')
    expect(ortho(pts)).toBe(true)
    expect(pts[0]).toEqual({ x: 0, y: 13 })
    expect(pts.at(-1)).toEqual({ x: 200, y: 120 })
  })
})

describe('router + waypoints', () => {
  it('uses manual bend points for elbow lines', () => {
    const rects = [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }, { id: 'b', x: 400, y: 200, w: 100, h: 60 }]
    const r = routeEdges(rects, [{ id: 'e', source: 'a', target: 'b', line: 'step', waypoints: [{ x: 300, y: 30 }, { x: 300, y: 230 }] }]).get('e')!
    expect(ortho(r.points)).toBe(true)
    expect(r.points.some((p) => p.x === 300)).toBe(true)
  })
})
