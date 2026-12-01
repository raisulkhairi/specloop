import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode } from '../types'
import { makeNode } from './nodeFactory'
import { buildSteps, focusRect, presentationState } from './presentation'
import { API, responseRow } from './apiContract'

const node = (id: string, x: number, y: number, shape: 'process' | 'terminal' | 'decision' = 'process', label = id) =>
  makeNode({ kind: 'shape', shape, label }, { x, y }, id)
const e = (source: string, target: string, label?: string): AppEdge => ({ id: `${source}>${target}`, source, target, type: 'floating', ...(label ? { label } : {}) })
const ids = (steps: ReturnType<typeof buildSteps>) => steps.map((s) => `${s.nodeId}${s.msg !== undefined ? `#${s.msg}` : ''}${s.revisit ? '↪' : ''}`)

// Start → Input → Valid? —No→ Error ↩ Input ; —Yes→ OK → End
const LOGIN = [
  node('start', 0, 0, 'terminal', 'Start'), node('input', 0, 100), node('valid', 0, 200, 'decision', 'Valid?'),
  node('err', 0, 350, 'process', 'Error'), node('ok', 300, 200, 'process', 'Dashboard'), node('end', 300, 350, 'terminal', 'End'),
]
const LOGIN_EDGES = [e('start', 'input'), e('input', 'valid'), e('valid', 'err', 'No'), e('valid', 'ok', 'Yes'), e('err', 'input'), e('ok', 'end')]

describe('buildSteps', () => {
  it('walks depth-first, "Yes" branch first, a loop becomes a "back to" step', () => {
    const steps = buildSteps(LOGIN, LOGIN_EDGES)
    expect(ids(steps)).toEqual(['start', 'input', 'valid', 'ok', 'end', 'err', 'input↪'])
    expect(steps.map((s) => s.label)).toEqual(['Start', 'input', 'Valid?', 'Yes → Dashboard', 'End', 'No → Error', '↪ back to input'])
    expect(steps[3].edgeId).toBe('valid>ok')
  })

  it('unlabeled branches go between Yes and No; ties are ordered top-left first', () => {
    const nodes = [node('d', 0, 0), node('n', 0, 100), node('u2', 200, 100), node('u1', 100, 100), node('y', 300, 100)]
    const steps = buildSteps(nodes, [e('d', 'n', 'no'), e('d', 'u2'), e('d', 'u1'), e('d', 'y', 'yes')])
    expect(ids(steps)).toEqual(['d', 'y', 'u1', 'u2', 'n'])
  })

  it('starts from the selected node, then the rest of the flow', () => {
    expect(ids(buildSteps(LOGIN, LOGIN_EDGES, 'ok'))).toEqual(['ok', 'end', 'start', 'input', 'valid', 'ok↪', 'err', 'input↪'])
  })

  it('multiple starts: Start/End first, then by position; cycles without a start are still covered', () => {
    const nodes = [node('b', 0, 0), node('a', 500, 500, 'terminal'), node('c', 0, 900), node('x', 900, 0), node('y', 900, 200)]
    const steps = buildSteps(nodes, [e('b', 'c'), e('a', 'c'), e('x', 'y'), e('y', 'x')])
    expect(ids(steps)).toEqual(['a', 'c', 'b', 'c↪', 'x', 'y', 'x↪'])
  })

  it('nodes without arrows (code, notes) are skipped; a standalone sequence is split per message & note', () => {
    const seq = makeNode({ kind: 'sequence', source: 'title: Login\nparticipant U as User\nU->>API: POST\nnote over API: check\nAPI-->>U: 200' }, { x: 0, y: 500 }, 'seq')
    const code = makeNode({ kind: 'code' }, { x: 0, y: 0 }, 'code')
    const steps = buildSteps([code, seq], [])
    expect(ids(steps)).toEqual(['seq#-1', 'seq#0', 'seq#1', 'seq#2'])
    expect(steps.map((s) => s.label)).toEqual(['Login', 'User → API: POST', 'Note (API): check', 'API ⇢ User: 200'])
  })

  it('a sequence connected by arrows joins the flow at its position', () => {
    const seq = makeNode({ kind: 'sequence', source: 'A->>B: x' }, { x: 0, y: 300 }, 'seq')
    expect(ids(buildSteps([node('s', 0, 0), seq, node('t', 0, 900)], [e('s', 'seq'), e('seq', 't')]))).toEqual(['s', 'seq#-1', 'seq#0', 't'])
  })

  it('canvas without a flow → empty; edges to missing nodes are ignored', () => {
    expect(buildSteps([node('a', 0, 0)], [e('a', 'ghost')])).toEqual([])
  })
})

describe('presentationState', () => {
  const steps = buildSteps(LOGIN, LOGIN_EDGES)
  it('earlier steps are past, the active step is current, the rest are not recorded (future)', () => {
    const s = presentationState(steps, 3)
    expect(Object.fromEntries(s.nodes)).toEqual({ start: 'past', input: 'past', valid: 'past', ok: 'current' })
    expect(Object.fromEntries(s.edges)).toEqual({ 'start>input': 'past', 'input>valid': 'past', 'valid>ok': 'current' })
  })
  it('a "back to" step highlights the earlier node as current', () => {
    const s = presentationState(steps, steps.length - 1)
    expect(s.nodes.get('input')).toBe('current')
    expect(s.edges.get('err>input')).toBe('current')
  })
})

describe('focusRect', () => {
  it('covers the active node and its arrow source', () => {
    const steps = buildSteps(LOGIN, LOGIN_EDGES)
    expect(focusRect(steps[3], LOGIN, LOGIN_EDGES)).toEqual({ x: 0, y: 200, width: 490, height: 110 })
  })
  it('sequence message: a band around the message row', () => {
    const seq = makeNode({ kind: 'sequence', source: 'A->>B: x' }, { x: 10, y: 1000 }, 'seq')
    const r = focusRect({ nodeId: 'seq', msg: 0, label: '' }, [seq], [], 150)!
    expect(r).toMatchObject({ x: 10, y: 990, height: 320 })
  })
})

describe('arrows from an API contract response', () => {
  const apiNode = { ...makeNode({ kind: 'api' }, { x: 0, y: 0 }, 'api') } as AppNode & { type: 'api' }
  const [ok, bad] = apiNode.data.responses
  const nodes = [apiNode, node('err', 600, 0, 'process', 'Show error'), node('done', 600, 300, 'process', 'Success page')]
  const edges: AppEdge[] = [
    { id: 'toErr', source: 'api', target: 'err', type: 'floating', data: { sourceResponse: bad.id } },
    { id: 'toDone', source: 'api', target: 'done', type: 'floating', data: { sourceResponse: ok.id } },
  ]

  it('branches are ordered lowest status first, label generated from the response status', () => {
    const steps = buildSteps(nodes, edges)
    expect(ids(steps)).toEqual(['api', 'done', 'err'])
    expect(steps[1].label).toBe(`${ok.status} ${ok.description} → Success page`)
    expect(steps[2].label).toBe(`${bad.status} ${bad.description} → Show error`)
    expect(steps[2].response).toEqual({ nodeId: 'api', resId: bad.id })
    expect(steps[0].response).toBeUndefined()
  })

  it('the API card stays "current" while one of its responses is traversed', () => {
    const steps = buildSteps(nodes, edges)
    expect(presentationState(steps, 2).nodes.get('api')).toBe('current')
    expect(presentationState(steps, 2).nodes.get('err')).toBe('current')
  })

  it('the camera frames the response row (not the whole card) + the target node', () => {
    // target node below the response row so the frame's top edge = the response row
    const far = nodes.map((n) => (n.id === 'err' ? { ...n, position: { x: 600, y: 900 } } : n))
    const steps = buildSteps(far, edges)
    const r = focusRect(steps[2], far, edges)!
    expect(r.y).toBe(responseRow(apiNode.data, bad.id)! - API.RESP / 2) // starts at the 400 status row, not the top of the card
    expect(r.y + r.height).toBe(900 + far[1].height!)
    expect(r.x + r.width).toBe(600 + far[1].width!)
  })
})
