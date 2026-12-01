import { describe, expect, it } from 'vitest'
import { shapeSize } from './shapeSize'
import { SHAPES } from '../../shared/shapeKinds'
import { normalizeCanvas, serializeCanvas } from './canvasFile'

describe('shapeSize', () => {
  it('a short label keeps the default size', () => {
    expect(shapeSize('process', 'Process')).toEqual({ width: SHAPES.process.width, height: SHAPES.process.height })
    expect(shapeSize('decision', 'Valid?')).toEqual({ width: SHAPES.decision.width, height: SHAPES.decision.height })
  })
  it('a long line widens the shape (capped); more lines make it taller', () => {
    const one = shapeSize('process', 'Interceptors: apiError → logging → deviceId → authCredentials')
    expect(one.width).toBeGreaterThan(SHAPES.process.width)
    expect(one.width).toBeLessThanOrEqual(360)
    const five = shapeSize('process', 'A\nB\nC\nD\nE')
    // 5 lines of 13px text need more than the 72px default once the 10% top/bottom inset is taken off
    expect(five.height).toBeGreaterThan(SHAPES.process.height)
    expect(five.width).toBe(SHAPES.process.width)
  })
  it('a given width only grows the height', () => {
    const s = shapeSize('process', 'Use cases\nLoadPaymentMethodPage, InitiatePayment,\nFetchPaymentStatus, FetchInvoice, ...', 190)
    expect(s.width).toBe(190)
    expect(s.height).toBeGreaterThan(SHAPES.process.height)
  })
})

describe('shapes in a canvas file', () => {
  const label = 'Use cases\nLoadPaymentMethodPage, InitiatePayment,\nFetchPaymentStatus, FetchInvoice, ...'
  const load = (node: Record<string, unknown>) => normalizeCanvas({ nodes: [{ id: 'u', type: 'shape', data: { shape: 'process', label }, ...node }], edges: [] }, 'x')
  it('not placed yet → full fitted size; once saved the size is written and reloads the same', () => {
    const c = load({})
    expect([c.nodes[0].width, c.nodes[0].height]).toEqual([shapeSize('process', label).width, shapeSize('process', label).height])
    const saved = JSON.parse(serializeCanvas({ ...c, nodes: [{ ...c.nodes[0], position: { x: 10, y: 10 } }] }))
    const again = normalizeCanvas(saved, 'x').nodes[0]
    expect([again.width, again.height]).toEqual([c.nodes[0].width, c.nodes[0].height])
  })
  it('already placed → default width (neighbors stay uncovered), taller when the label needs it', () => {
    const n = load({ position: { x: 0, y: 0 } }).nodes[0]
    expect(n.width).toBe(SHAPES.process.width)
    expect(n.height).toBe(shapeSize('process', label, SHAPES.process.width).height)
    expect(n.height).toBeGreaterThan(SHAPES.process.height)
  })
  it('a size written in the file is kept; a short label keeps the default and writes nothing', () => {
    expect([load({ position: { x: 0, y: 0 }, width: 300, height: 200 }).nodes[0].width, load({ position: { x: 0, y: 0 }, width: 300, height: 200 }).nodes[0].height]).toEqual([300, 200])
    const c = normalizeCanvas({ nodes: [{ id: 'p', type: 'shape', position: { x: 0, y: 0 }, data: { shape: 'process', label: 'Pay' } }], edges: [] }, 'x')
    const out = JSON.parse(serializeCanvas(c)).nodes[0]
    expect(out.width).toBeUndefined()
    expect(out.height).toBeUndefined()
  })
})
