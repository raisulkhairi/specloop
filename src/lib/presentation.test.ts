import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode } from '../types'
import { makeNode } from './nodeFactory'
import { buildSteps, focusRect, presentationState } from './presentation'
import { API, responseRow } from './apiContract'

const node = (id: string, x: number, y: number, shape: 'process' | 'terminal' | 'decision' = 'process', label = id) =>
  makeNode({ kind: 'shape', shape, label }, { x, y }, id)
const e = (source: string, target: string, label?: string): AppEdge => ({ id: `${source}>${target}`, source, target, type: 'floating', ...(label ? { label } : {}) })
const ids = (steps: ReturnType<typeof buildSteps>) => steps.map((s) => `${s.nodeId}${s.msg !== undefined ? `#${s.msg}` : ''}${s.revisit ? '↪' : ''}`)

// Start → Input → Valid? —Tidak→ Error ↩ Input ; —Ya→ OK → End
const LOGIN = [
  node('start', 0, 0, 'terminal', 'Start'), node('input', 0, 100), node('valid', 0, 200, 'decision', 'Valid?'),
  node('err', 0, 350, 'process', 'Error'), node('ok', 300, 200, 'process', 'Dashboard'), node('end', 300, 350, 'terminal', 'End'),
]
const LOGIN_EDGES = [e('start', 'input'), e('input', 'valid'), e('valid', 'err', 'Tidak'), e('valid', 'ok', 'Ya'), e('err', 'input'), e('ok', 'end')]

describe('buildSteps', () => {
  it('menelusuri depth-first, cabang "Ya" dulu, loop jadi langkah "kembali ke"', () => {
    const steps = buildSteps(LOGIN, LOGIN_EDGES)
    expect(ids(steps)).toEqual(['start', 'input', 'valid', 'ok', 'end', 'err', 'input↪'])
    expect(steps.map((s) => s.label)).toEqual(['Start', 'input', 'Valid?', 'Ya → Dashboard', 'End', 'Tidak → Error', '↪ kembali ke input'])
    expect(steps[3].edgeId).toBe('valid>ok')
  })

  it('cabang tanpa label di antara Ya dan Tidak; seri diurutkan kiri-atas', () => {
    const nodes = [node('d', 0, 0), node('n', 0, 100), node('u2', 200, 100), node('u1', 100, 100), node('y', 300, 100)]
    const steps = buildSteps(nodes, [e('d', 'n', 'no'), e('d', 'u2'), e('d', 'u1'), e('d', 'y', 'yes')])
    expect(ids(steps)).toEqual(['d', 'y', 'u1', 'u2', 'n'])
  })

  it('mulai dari node terpilih, lalu sisa alur', () => {
    expect(ids(buildSteps(LOGIN, LOGIN_EDGES, 'ok'))).toEqual(['ok', 'end', 'start', 'input', 'valid', 'ok↪', 'err', 'input↪'])
  })

  it('beberapa awal: Start/End didahulukan, lalu urut posisi; siklus tanpa awal tetap tercakup', () => {
    const nodes = [node('b', 0, 0), node('a', 500, 500, 'terminal'), node('c', 0, 900), node('x', 900, 0), node('y', 900, 200)]
    const steps = buildSteps(nodes, [e('b', 'c'), e('a', 'c'), e('x', 'y'), e('y', 'x')])
    expect(ids(steps)).toEqual(['a', 'c', 'b', 'c↪', 'x', 'y', 'x↪'])
  })

  it('node tanpa panah (code, catatan) dilewati; sequence lepas dipecah per pesan & note', () => {
    const seq = makeNode({ kind: 'sequence', source: 'title: Login\nparticipant U as User\nU->>API: POST\nnote over API: cek\nAPI-->>U: 200' }, { x: 0, y: 500 }, 'seq')
    const code = makeNode({ kind: 'code' }, { x: 0, y: 0 }, 'code')
    const steps = buildSteps([code, seq], [])
    expect(ids(steps)).toEqual(['seq#-1', 'seq#0', 'seq#1', 'seq#2'])
    expect(steps.map((s) => s.label)).toEqual(['Login', 'User → API: POST', 'Catatan (API): cek', 'API ⇢ User: 200'])
  })

  it('sequence yang tersambung panah ikut alur di posisinya', () => {
    const seq = makeNode({ kind: 'sequence', source: 'A->>B: x' }, { x: 0, y: 300 }, 'seq')
    expect(ids(buildSteps([node('s', 0, 0), seq, node('t', 0, 900)], [e('s', 'seq'), e('seq', 't')]))).toEqual(['s', 'seq#-1', 'seq#0', 't'])
  })

  it('kanvas tanpa alur → kosong; edge ke node yang hilang diabaikan', () => {
    expect(buildSteps([node('a', 0, 0)], [e('a', 'ghost')])).toEqual([])
  })
})

describe('presentationState', () => {
  const steps = buildSteps(LOGIN, LOGIN_EDGES)
  it('langkah sebelumnya past, langkah aktif current, sisanya tidak tercatat (future)', () => {
    const s = presentationState(steps, 3)
    expect(Object.fromEntries(s.nodes)).toEqual({ start: 'past', input: 'past', valid: 'past', ok: 'current' })
    expect(Object.fromEntries(s.edges)).toEqual({ 'start>input': 'past', 'input>valid': 'past', 'valid>ok': 'current' })
  })
  it('langkah "kembali ke" menyorot node lama sebagai current', () => {
    const s = presentationState(steps, steps.length - 1)
    expect(s.nodes.get('input')).toBe('current')
    expect(s.edges.get('err>input')).toBe('current')
  })
})

describe('focusRect', () => {
  it('mencakup node aktif dan asal panahnya', () => {
    const steps = buildSteps(LOGIN, LOGIN_EDGES)
    expect(focusRect(steps[3], LOGIN, LOGIN_EDGES)).toEqual({ x: 0, y: 200, width: 490, height: 110 })
  })
  it('pesan sequence: pita di sekitar baris pesan', () => {
    const seq = makeNode({ kind: 'sequence', source: 'A->>B: x' }, { x: 10, y: 1000 }, 'seq')
    const r = focusRect({ nodeId: 'seq', msg: 0, label: '' }, [seq], [], 150)!
    expect(r).toMatchObject({ x: 10, y: 990, height: 320 })
  })
})

describe('panah dari response API contract', () => {
  const apiNode = { ...makeNode({ kind: 'api' }, { x: 0, y: 0 }, 'api') } as AppNode & { type: 'api' }
  const [ok, bad] = apiNode.data.responses
  const nodes = [apiNode, node('err', 600, 0, 'process', 'Tampilkan error'), node('done', 600, 300, 'process', 'Halaman sukses')]
  const edges: AppEdge[] = [
    { id: 'toErr', source: 'api', target: 'err', type: 'floating', data: { sourceResponse: bad.id } },
    { id: 'toDone', source: 'api', target: 'done', type: 'floating', data: { sourceResponse: ok.id } },
  ]

  it('cabang diurutkan status kecil dulu, label otomatis dari status response', () => {
    const steps = buildSteps(nodes, edges)
    expect(ids(steps)).toEqual(['api', 'done', 'err'])
    expect(steps[1].label).toBe(`${ok.status} ${ok.description} → Halaman sukses`)
    expect(steps[2].label).toBe(`${bad.status} ${bad.description} → Tampilkan error`)
    expect(steps[2].response).toEqual({ nodeId: 'api', resId: bad.id })
    expect(steps[0].response).toBeUndefined()
  })

  it('kartu API tetap "current" selama response-nya dilalui', () => {
    const steps = buildSteps(nodes, edges)
    expect(presentationState(steps, 2).nodes.get('api')).toBe('current')
    expect(presentationState(steps, 2).nodes.get('err')).toBe('current')
  })

  it('kamera membingkai baris response (bukan seluruh kartu) + node tujuan', () => {
    // node tujuan di bawah baris response supaya batas atas bingkai = baris response
    const far = nodes.map((n) => (n.id === 'err' ? { ...n, position: { x: 600, y: 900 } } : n))
    const steps = buildSteps(far, edges)
    const r = focusRect(steps[2], far, edges)!
    expect(r.y).toBe(responseRow(apiNode.data, bad.id)! - API.RESP / 2) // mulai di baris status 400, bukan puncak kartu
    expect(r.y + r.height).toBe(900 + far[1].height!)
    expect(r.x + r.width).toBe(600 + far[1].width!)
  })
})
