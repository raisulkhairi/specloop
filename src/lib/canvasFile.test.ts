import { describe, expect, it } from 'vitest'
import { normalizeCanvas, parseCanvasText, serializeCanvas } from './canvasFile'
import { SHAPE_SIZE } from './nodeFactory'
import { SHAPES } from '../../shared/shapeKinds'
import { tableSize } from '../../shared/erd'
import { TEMPLATES } from '../templates'
import type { AppNode } from '../types'

const MIN = {
  specsight: 1, name: 'Login', nodes: [
    { id: 'start', type: 'shape', data: { shape: 'terminal', label: 'Start' } },
    { id: 'valid', type: 'shape', data: { shape: 'decision', label: 'Valid?' } },
  ], edges: [{ id: 'e1', source: 'start', target: 'valid' }],
}
const byId = (nodes: AppNode[], id: string) => nodes.find((n) => n.id === id)!

describe('normalizeCanvas', () => {
  it('file minimal: default terisi, node tanpa posisi masuk needsLayout', () => {
    const c = normalizeCanvas(MIN, 'x')
    expect(c.name).toBe('Login')
    expect(c.nodes[0]).toMatchObject({ width: SHAPE_SIZE.terminal.width, height: SHAPE_SIZE.terminal.height, data: { color: SHAPES.terminal.color } })
    expect(c.needsLayout).toEqual(['start', 'valid'])
    expect(c.edges[0].type).toBe('floating')
    expect(c.warnings).toEqual([])
  })

  it('nama kosong → fallbackName', () => {
    expect(normalizeCanvas({ nodes: [], edges: [] }, 'cadangan').name).toBe('cadangan')
  })

  it('tinggi tabel dihitung ulang dari isinya; lebar resize manual tetap', () => {
    const raw = { nodes: [{ id: 't', type: 'table', position: { x: 0, y: 0 }, width: 400, height: 999, data: { name: 'users', columns: [
      { name: 'id', type: 'bigint', pk: true }, { name: 'email', type: 'text' }, { name: 'name', type: 'text' },
    ] } }], edges: [] }
    const c = normalizeCanvas(raw, 'x')
    const t = byId(c.nodes, 't')
    expect(t.width).toBe(400)
    expect(t.height).toBe(tableSize(t.data as never, 400).height)
    const out = JSON.parse(serializeCanvas(c))
    expect(out.nodes[0].height).toBeUndefined()
    expect(out.nodes[0].width).toBe(400)
  })

  it('tabel tanpa id kolom → c_<name>; edge sourceColumn ke c_user_id tetap valid', () => {
    const raw = { nodes: [
      { id: 'orders', type: 'table', data: { name: 'orders', columns: [{ name: 'id', type: 'bigint', pk: true }, { name: 'user_id', type: 'bigint', fk: true }] } },
      { id: 'users', type: 'table', data: { name: 'users', columns: [{ name: 'id', type: 'bigint', pk: true }] } },
    ], edges: [{ id: 'r', source: 'orders', target: 'users', data: { relation: 'n-1', sourceColumn: 'c_user_id', targetColumn: 'c_id' } }] }
    const c = normalizeCanvas(raw, 'x')
    const o = byId(c.nodes, 'orders')
    expect(o.type === 'table' && o.data.columns.map((x) => x.id)).toEqual(['c_id', 'c_user_id'])
    expect(c.edges[0].data).toMatchObject({ sourceColumn: 'c_user_id' })
  })

  it('sequence dibangun dari source Mermaid', () => {
    const c = normalizeCanvas({ nodes: [{ id: 's', type: 'sequence', data: { source: 'actor A\nparticipant B\nA->>B: hai' } }], edges: [] }, 'x')
    const s = byId(c.nodes, 's')
    expect(s.type === 'sequence' && s.data.participants.map((p) => p.id)).toEqual(['A', 'B'])
    expect(s.type === 'sequence' && s.data.messages).toHaveLength(1)
  })

  it('sequence dengan source rusak → warning, tetap ada node', () => {
    const c = normalizeCanvas({ nodes: [{ id: 's', type: 'sequence', data: { source: 'alt tanpa end' } }], edges: [] }, 'x')
    expect(byId(c.nodes, 's')).toBeTruthy()
    expect(c.warnings.join(' ')).toContain('s')
  })

  it('comment dari text → thread satu pesan berid m1', () => {
    const c = normalizeCanvas({ nodes: [
      { id: 'a', type: 'shape', position: { x: 0, y: 0 }, data: { shape: 'process', label: 'A' } },
      { id: 'c', type: 'comment', position: { x: 300, y: 0 }, data: { target: 'a', text: 'cek ini' } },
    ], edges: [] }, 'x')
    const n = byId(c.nodes, 'c')
    expect(n.type === 'comment' && n.data.thread.map((m) => [m.id, m.text])).toEqual([['m1', 'cek ini']])
    expect(n.type === 'comment' && n.data.resolved).toBe(false)
  })

  it('swimlane: lane berupa teks → id <node>_l<i>', () => {
    const c = normalizeCanvas({ nodes: [{ id: 'p', type: 'swimlane', data: { lanes: ['User', 'Sistem'] } }], edges: [] }, 'x')
    const p = byId(c.nodes, 'p')
    expect(p.type === 'swimlane' && p.data.lanes.map((l) => [l.id, l.label])).toEqual([['p_l1', 'User'], ['p_l2', 'Sistem']])
  })

  it('response API tanpa id → <node>_r<i>', () => {
    const c = normalizeCanvas({ nodes: [{ id: 'login', type: 'api', data: { method: 'POST', url: '/login', responses: [{ status: 200 }, { status: 401, description: 'Salah' }] } }], edges: [] }, 'x')
    const a = byId(c.nodes, 'login')
    expect(a.type === 'api' && a.data.responses.map((r) => r.id)).toEqual(['login_r1', 'login_r2'])
  })

  it('edge tanpa id → e_<source>_<target>, duplikat diberi akhiran', () => {
    const c = normalizeCanvas({ nodes: MIN.nodes, edges: [{ source: 'start', target: 'valid' }, { source: 'start', target: 'valid' }] }, 'x')
    expect(c.edges.map((e) => e.id)).toEqual(['e_start_valid', 'e_start_valid_2'])
  })

  it('id duplikat, edge ke node hilang, type tak dikenal → dibuang + warning yang menyebut id', () => {
    const c = normalizeCanvas({ nodes: [
      ...MIN.nodes, { id: 'start', type: 'shape', data: { shape: 'process' } }, { id: 'aneh', type: 'gizmo', data: {} },
    ], edges: [{ id: 'e9', source: 'start', target: 'hilang' }] }, 'x')
    expect(c.nodes.map((n) => n.id)).toEqual(['start', 'valid'])
    expect(c.edges).toEqual([])
    const w = c.warnings.join('\n')
    expect(w).toContain('start')
    expect(w).toContain('aneh')
    expect(w).toContain('e9')
  })

  it('bukan objek kanvas → kosong + warning', () => {
    const c = normalizeCanvas([1, 2], 'x')
    expect(c.nodes).toEqual([])
    expect(c.warnings.length).toBeGreaterThan(0)
  })
})

describe('serializeCanvas', () => {
  it('serialize(normalize(file minimal)) hanya menambah position', () => {
    const c = normalizeCanvas(MIN, 'x')
    const placed = c.nodes.map((n, i) => ({ ...n, position: { x: i * 10.4, y: 0 } }))
    const out = JSON.parse(serializeCanvas({ ...c, nodes: placed }))
    expect(out).toEqual({
      specsight: 1, name: 'Login',
      nodes: [
        { id: 'start', type: 'shape', position: { x: 0, y: 0 }, data: { shape: 'terminal', label: 'Start' } },
        { id: 'valid', type: 'shape', position: { x: 10, y: 0 }, data: { shape: 'decision', label: 'Valid?' } },
      ],
      edges: [{ id: 'e1', source: 'start', target: 'valid' }],
    })
  })

  it('field sementara dibuang dan key berurutan stabil', () => {
    const c = normalizeCanvas(MIN, 'x')
    const dirty = c.nodes.map((n) => ({ ...n, selected: true, dragging: false, measured: { width: 1, height: 1 } }))
    const text = serializeCanvas({ ...c, nodes: dirty })
    expect(text).not.toMatch(/selected|dragging|measured/)
    expect(Object.keys(JSON.parse(text).nodes[0])).toEqual(['id', 'type', 'position', 'data'])
    expect(text.endsWith('\n')).toBe(true)
  })

  it('stabil: serialize ∘ normalize pada output serialize adalah identitas', () => {
    const once = serializeCanvas(normalizeCanvas(MIN, 'x'))
    expect(serializeCanvas(normalizeCanvas(JSON.parse(once), 'x'))).toBe(once)
  })

  it('edge dengan gaya non-default menyimpan hanya yang berbeda', () => {
    const c = normalizeCanvas({ ...MIN, edges: [{ id: 'e1', source: 'start', target: 'valid', label: 'Ya', data: { dashed: true, line: 'step' } }] }, 'x')
    expect(JSON.parse(serializeCanvas(c)).edges[0]).toEqual({ id: 'e1', source: 'start', target: 'valid', label: 'Ya', data: { dashed: true } })
  })

  it.each(Object.keys(TEMPLATES))('template %s lolos round-trip tanpa kehilangan node/edge', (id) => {
    const t = TEMPLATES[id as keyof typeof TEMPLATES]
    const once = serializeCanvas({ name: t.docName, nodes: t.nodes, edges: t.edges })
    const back = normalizeCanvas(JSON.parse(once), 'x')
    expect(back.nodes.map((n) => n.id)).toEqual(t.nodes.map((n) => n.id))
    expect(back.edges.map((e) => e.id)).toEqual(t.edges.map((e) => e.id))
    expect(back.warnings).toEqual([])
    expect(serializeCanvas(back)).toBe(once)
  })
})

describe('parseCanvasText', () => {
  it('JSON valid', () => {
    expect(parseCanvasText('{"nodes":[]}')).toEqual({ ok: true, raw: { nodes: [] } })
  })
  it('melaporkan baris & kolom JSON rusak', () => {
    const r = parseCanvasText('{\n  "a": 1,\n  oops\n}')
    expect(r).toMatchObject({ ok: false, line: 3 })
    expect(r.ok === false && r.column).toBeGreaterThan(0)
  })
  it('lokasi tetap tepat walau pesan JSON.parse tidak menyebut posisi', () => {
    expect(parseCanvasText('{\n  "nodes": [\n  oops\n}')).toMatchObject({ ok: false, line: 3, column: 3 })
    expect(parseCanvasText('{"a": [1, 2,]}')).toMatchObject({ ok: false, line: 1, column: 13 })
    expect(parseCanvasText('{"a": 1')).toMatchObject({ ok: false, line: 1, column: 8 })
  })
  it('pesan error tanpa potongan isi file', () => {
    const r = parseCanvasText('{\n  "nodes": [\n  rusak\n}')
    expect(r.ok === false && r.error).toBe("Unexpected token 'r'")
  })
})
