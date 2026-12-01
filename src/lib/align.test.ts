import { describe, expect, it } from 'vitest'
import type { AppNode, FrameNodeT } from '../types'
import { makeNode } from './nodeFactory'
import { arrange, arrangeTargets } from './align'

// process = 190×72, decision = 170×110
const box = (id: string, x: number, y: number, shape: 'process' | 'decision' = 'process') => makeNode({ kind: 'shape', shape, label: id }, { x, y }, id)
const frame = (id: string, x: number, y: number, w: number, h: number, members: string[]) =>
  makeNode({ kind: 'frame', title: id, members, width: w, height: h }, { x, y }, id) as FrameNodeT
const pos = (nodes: AppNode[]) => Object.fromEntries(nodes.map((n) => [n.id, [n.position.x, n.position.y]]))
const members = (nodes: AppNode[], id: string) => (nodes.find((n) => n.id === id) as FrameNodeT).data.members

const ABC = [box('a', 0, 0), box('b', 300, 50, 'decision'), box('c', 100, 400)]

describe('align', () => {
  it.each([
    ['left', { a: [0, 0], b: [0, 50], c: [0, 400] }],
    ['right', { a: [280, 0], b: [300, 50], c: [280, 400] }],
    ['hcenter', { a: [140, 0], b: [150, 50], c: [140, 400] }],
    ['top', { a: [0, 0], b: [300, 0], c: [100, 0] }],
    ['bottom', { a: [0, 400], b: [300, 362], c: [100, 400] }],
    ['vcenter', { a: [0, 200], b: [300, 181], c: [100, 200] }],
  ] as const)('%s', (op, expected) => {
    expect(pos(arrange(ABC, ['a', 'b', 'c'], op))).toEqual(expected)
  })

  it('only selected nodes move', () => {
    const out = arrange([...ABC, box('x', 999, 999)], ['a', 'c'], 'top')
    expect(pos(out).x).toEqual([999, 999])
    expect(pos(out).b).toEqual([300, 50])
  })

  it('fewer than 2 nodes or no change → same array', () => {
    expect(arrange(ABC, ['a'], 'left')).toBe(ABC)
    const aligned = arrange(ABC, ['a', 'c'], 'top')
    expect(arrange(aligned, ['a', 'c'], 'top')).toBe(aligned)
  })
})

describe('distribute', () => {
  it('horizontal: ends stay put, equal gaps between edges, ordered by center', () => {
    const nodes = [box('a', 0, 0), box('c', 1000, 20), box('b', 200, 40)] // gaps 10 and 610 → 310/310
    const out = pos(arrange(nodes, ['a', 'b', 'c'], 'distribute-h'))
    expect(out).toEqual({ a: [0, 0], b: [500, 40], c: [1000, 20] })
  })

  it('vertical with different heights', () => {
    const nodes = [box('a', 0, 0), box('b', 0, 100, 'decision'), box('c', 0, 600)]
    // total 672 - (72+110+72) = 418 → gap 209
    expect(pos(arrange(nodes, ['a', 'b', 'c'], 'distribute-v'))).toEqual({ a: [0, 0], b: [0, 281], c: [0, 600] })
  })

  it('needs at least 3 nodes', () => {
    expect(arrange(ABC, ['a', 'b'], 'distribute-h')).toBe(ABC)
  })
})

describe('frame', () => {
  const nodes = () => [frame('F', 500, 500, 300, 200, ['m']), box('m', 520, 560), box('a', 0, 0)]

  it('a frame carries its members', () => {
    const out = pos(arrange(nodes(), ['F', 'a'], 'top'))
    expect(out.F).toEqual([500, 0])
    expect(out.m).toEqual([520, 60])
  })

  it('members whose frame is also selected are not aligned on their own', () => {
    expect(arrangeTargets(nodes(), ['F', 'm', 'a']).map((n) => n.id)).toEqual(['F', 'a'])
    expect(pos(arrange(nodes(), ['F', 'm', 'a'], 'left')).m).toEqual([20, 560])
  })

  it('a node that leaves its frame due to alignment is removed from membership', () => {
    const out = arrange(nodes(), ['m', 'a'], 'left') // m moves to x=0, leaving F
    expect(members(out, 'F')).toEqual([])
  })
})
