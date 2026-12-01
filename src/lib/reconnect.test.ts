import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode, SwimlaneNodeT } from '../types'
import { makeNode } from './nodeFactory'
import { nodeAtPoint, portFromHandle, reconnectEdge, sidePoint } from './reconnect'

const box = (id: string, x: number, y: number) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id) // 190×72
const e = (id: string, s: string, t: string, data: AppEdge['data'] = {}): AppEdge => ({ id, source: s, target: t, type: 'floating', data })

describe('reconnectEdge', () => {
  const nodes = [box('a', 0, 0), box('b', 300, 0), box('c', 0, 300)]
  it('moves the target / source end to another element', () => {
    const r = reconnectEdge([e('e1', 'a', 'b')], nodes, 'e1', 'target', 'c')
    expect('edges' in r && r.edges[0]).toMatchObject({ source: 'a', target: 'c', targetHandle: null })
    const r2 = reconnectEdge([e('e1', 'a', 'b')], nodes, 'e1', 'source', 'c')
    expect('edges' in r2 && r2.edges[0]).toMatchObject({ source: 'c', target: 'b' })
  })
  it('refuses to connect to its own other end; unchanged = empty error', () => {
    expect(reconnectEdge([e('e1', 'a', 'b')], nodes, 'e1', 'target', 'a')).toEqual({ error: expect.stringContaining('same') })
    expect(reconnectEdge([e('e1', 'a', 'b')], nodes, 'e1', 'target', 'b')).toEqual({ error: '' })
  })
  it('API response / ERD column port is carried over; old end data is dropped', () => {
    const api = makeNode({ kind: 'api' }, { x: 600, y: 0 }, 'api')
    const res = api.type === 'api' ? api.data.responses[1].id : ''
    const r = reconnectEdge([e('e1', 'a', 'b', { color: '#f00' })], [...nodes, api], 'e1', 'source', 'api', { response: res })
    expect('edges' in r && r.edges[0].data).toEqual({ color: '#f00', sourceResponse: res })
    // moved from the API to a plain shape → sourceResponse dropped
    const back = reconnectEdge(('edges' in r && r.edges) as AppEdge[], [...nodes, api], 'e1', 'source', 'c')
    expect('edges' in back && back.edges[0].data).toEqual({ color: '#f00' })
  })
  it('ERD relations only to tables', () => {
    const t1 = makeNode({ kind: 'table', name: 'users' }, { x: 0, y: 600 }, 't1'), t2 = makeNode({ kind: 'table', name: 'orders' }, { x: 400, y: 600 }, 't2')
    const t3 = makeNode({ kind: 'table', name: 'items' }, { x: 800, y: 600 }, 't3')
    const rel = e('r', 't2', 't1', { relation: 'n-1', sourceColumn: 'c1', targetColumn: 'pk' })
    expect(reconnectEdge([rel], [...nodes, t1, t2, t3], 'r', 'target', 'a')).toEqual({ error: expect.stringContaining('tables') })
    const ok = reconnectEdge([rel], [...nodes, t1, t2, t3], 'r', 'target', 't3', { column: 'pk3' })
    expect('edges' in ok && ok.edges[0].data).toEqual({ relation: 'n-1', sourceColumn: 'c1', targetColumn: 'pk3' })
  })
})

describe('nodeAtPoint & portFromHandle', () => {
  it('elements inside a swimlane can be targeted; empty lane / pool area & comments cannot (cancel)', () => {
    const pool = makeNode({ kind: 'swimlane', lanes: ['L1'] }, { x: -100, y: -100 }, 'P') as SwimlaneNodeT
    const cmt = makeNode({ kind: 'comment', text: 'x' }, { x: 10, y: 10 }, 'cm')
    const ns: AppNode[] = [pool, box('a', 0, 0), cmt]
    expect(nodeAtPoint(ns, { x: 20, y: 20 })?.id).toBe('a')
    expect(nodeAtPoint(ns, { x: 500, y: 100 })).toBeNull()
    expect(nodeAtPoint(ns, { x: 20, y: 20 }, ['a'])).toBeNull()
    expect(nodeAtPoint(ns, { x: 5000, y: 5000 })).toBeNull()
  })
  it('frames can still be targeted; elements inside take precedence', () => {
    const frame = makeNode({ kind: 'frame', members: ['a'] }, { x: -100, y: -100 }, 'F')
    const ns: AppNode[] = [frame, box('a', 0, 0)]
    expect(nodeAtPoint(ns, { x: 20, y: 20 })?.id).toBe('a')
    expect(nodeAtPoint(ns, { x: 250, y: 150 })?.id).toBe('F')
  })
  it('reconnectEdge rejects swimlane / comment', () => {
    const pool = makeNode({ kind: 'swimlane', lanes: ['L1'] }, { x: 0, y: 0 }, 'P')
    expect(reconnectEdge([e('e1', 'a', 'b')], [box('a', 0, 0), box('b', 300, 0), pool], 'e1', 'target', 'P')).toEqual({ error: expect.stringContaining('cannot be connected') })
  })
  it('id handle → port', () => {
    expect(portFromHandle('col:abc:l')).toEqual({ column: 'abc' })
    expect(portFromHandle('res:r1:r')).toEqual({ response: 'r1' })
    expect(portFromHandle('r')).toEqual({})
    expect(portFromHandle(null)).toEqual({})
  })
})

describe('sidePoint (preview snaps to the side of the target element)', () => {
  const box = { x: 100, y: 100, width: 200, height: 80 }
  it('picks the side facing the stationary arrow end', () => {
    expect(sidePoint(box, { x: -100, y: 140 })).toMatchObject({ x: 100, y: 140, pos: 'left' })
    expect(sidePoint(box, { x: 600, y: 140 })).toMatchObject({ x: 300, y: 140, pos: 'right' })
    expect(sidePoint(box, { x: 200, y: -200 })).toMatchObject({ x: 200, y: 100, pos: 'top' })
    expect(sidePoint(box, { x: 200, y: 500 })).toMatchObject({ x: 200, y: 180, pos: 'bottom' })
  })
  it('a wide box does not always pick top/bottom', () => {
    expect(sidePoint({ x: 0, y: 0, width: 600, height: 60 }, { x: 900, y: 0 }).pos).toBe('right') // |dx|/w = 1 ≥ |dy|/h = 0.5
  })
})
