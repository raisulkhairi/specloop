import { describe, expect, it } from 'vitest'
import { findCrowding, findFlowGaps } from './flowGaps'
import { makeNode } from './nodeFactory'
import type { AppEdge, AppNode } from '../types'
import type { ShapeKind } from '../../shared/shapeKinds'

const s = (id: string, shape: ShapeKind) => makeNode({ kind: 'shape', shape, label: id }, { x: 0, y: 0 }, id)
const e = (a: string, b: string): AppEdge => ({ id: `${a}-${b}`, source: a, target: b })
const ids = (r: ReturnType<typeof findFlowGaps>) => r.map((g) => `${g.kind}:${g.id}`)

describe('findFlowGaps', () => {
  it('a complete flow has no gaps', () => {
    const nodes = [s('start', 'terminal'), s('ask', 'decision'), s('pay', 'process'), s('next', 'offpage'), s('from', 'offpage'), s('end', 'terminal')]
    expect(findFlowGaps(nodes, [e('start', 'ask'), e('ask', 'pay'), e('ask', 'next'), e('from', 'pay'), e('pay', 'end')])).toEqual([])
  })
  it('flowchart: a step with no way out, a step nothing leads to, a decision with one branch', () => {
    const nodes = [s('start', 'terminal'), s('ask', 'decision'), s('pay', 'process'), s('shown', 'display'), s('orphan', 'process'), s('end', 'terminal')]
    const r = findFlowGaps(nodes, [e('start', 'ask'), e('ask', 'pay'), e('pay', 'shown'), e('orphan', 'end')])
    expect(ids(r).sort()).toEqual(['dead-end:shown', 'decision:ask', 'unreachable:orphan'])
  })
  it('without a terminal (architecture, notes) only decisions are checked', () => {
    const nodes: AppNode[] = [s('fe', 'process'), s('db', 'database'), s('loose', 'process'), s('ask', 'decision')]
    expect(ids(findFlowGaps(nodes, [e('fe', 'db')]))).toEqual(['decision:ask'])
  })
  it('annotations are ignored; an edge from an api response counts as a way in', () => {
    const api = makeNode({ kind: 'api' }, { x: 0, y: 0 }, 'api')
    const nodes = [s('start', 'terminal'), api, s('ok', 'process'), s('note', 'annotation'), s('end', 'terminal')]
    expect(findFlowGaps(nodes, [e('start', 'api'), e('api', 'ok'), e('ok', 'end')])).toEqual([])
  })
})

describe('findCrowding', () => {
  it('long edge labels and nodes with many outgoing edges', () => {
    const nodes = ['m', 'a', 'b', 'c', 'd', 'x'].map((id) => s(id, 'process'))
    const edges = ['a', 'b', 'c', 'd', 'x'].map((t) => e('m', t))
    edges[0] = { ...edges[0], label: 'initiate e-wallet gagal (?state=failed-connect)' }
    edges[1] = { ...edges[1], label: 'QRIS' }
    expect(findCrowding(nodes, edges)).toEqual([
      { kind: 'long-label', id: 'm-a', label: 'initiate e-wallet gagal (?state=failed-connect)' },
      { kind: 'fan-out', id: 'm', count: 5 },
    ])
    expect(findCrowding(nodes, edges.slice(1))).toEqual([])
  })
})
