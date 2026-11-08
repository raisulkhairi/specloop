import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode, FrameNodeT } from '../types'
import { makeNode } from './nodeFactory'
import { descendants, frameAt, frameFirst, groupNodes, isFrame, parentMap, reassignDropped, remapMembers, ungroup } from './frames'
import { autoLayout } from './layout'

const shape = (id: string, x: number, y: number) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id) // 190×72
const frame = (id: string, x: number, y: number, w: number, h: number, members: string[] = []) =>
  makeNode({ kind: 'frame', title: id, members, width: w, height: h }, { x, y }, id) as FrameNodeT
const edge = (s: string, t: string): AppEdge => ({ id: `${s}-${t}`, source: s, target: t, type: 'floating' })
const members = (nodes: AppNode[], id: string) => (nodes.find((n) => n.id === id) as FrameNodeT).data.members
const rect = (n: AppNode) => ({ x1: n.position.x, y1: n.position.y, x2: n.position.x + (n.width ?? 0), y2: n.position.y + (n.height ?? 0) })
const byId = (nodes: AppNode[], id: string) => nodes.find((n) => n.id === id)!

describe('keanggotaan', () => {
  const nodes = [frame('F', 0, 0, 1000, 800, ['G', 'a']), frame('G', 50, 50, 400, 300, ['b', 'ghost']), shape('a', 600, 100), shape('b', 100, 100), shape('c', 2000, 0)]

  it('parentMap mengabaikan id yang sudah tidak ada', () => {
    expect([...parentMap(nodes)]).toEqual([['G', 'F'], ['a', 'F'], ['b', 'G']])
  })

  it('descendants rekursif dan aman dari siklus', () => {
    expect([...descendants('F', nodes)].sort()).toEqual(['G', 'a', 'b'])
    const cyc = [frame('X', 0, 0, 10, 10, ['Y']), frame('Y', 0, 0, 10, 10, ['X'])]
    expect([...descendants('X', cyc)]).toEqual(['Y'])
  })

  it('frameAt memilih frame terkecil yang memuat titik tengah', () => {
    expect(frameAt(nodes, shape('p', 100, 100))?.id).toBe('G')
    expect(frameAt(nodes, shape('p', 600, 600))?.id).toBe('F')
    expect(frameAt(nodes, shape('p', 3000, 0))).toBeNull()
    // frame tidak bisa masuk ke dirinya sendiri atau keturunannya
    expect(frameAt(nodes, byId(nodes, 'G'))?.id).toBe('F')
  })

  it('reassignDropped: masuk, pindah, dan keluar frame', () => {
    const moved = nodes.map((n) => (n.id === 'c' ? { ...n, position: { x: 120, y: 200 } } : n.id === 'b' ? { ...n, position: { x: 3000, y: 0 } } : n))
    const out = reassignDropped(moved, ['c', 'b'])
    expect(members(out, 'G')).toEqual(['ghost', 'c'])
    expect(members(out, 'F')).toEqual(['G', 'a'])
    expect(reassignDropped(nodes, ['a'])).toBe(nodes) // tidak berubah → array yang sama
  })

  it('anggota yang ikut di-drag bersama frame-nya tetap di frame itu', () => {
    const moved = nodes.map((n) => (n.id === 'G' || n.id === 'b' ? { ...n, position: { x: n.position.x + 5000, y: n.position.y } } : n))
    const out = reassignDropped(moved, ['G', 'b'])
    expect(members(out, 'G')).toContain('b')
    expect(members(out, 'F')).not.toContain('G') // G keluar dari F
  })
})

describe('group / ungroup', () => {
  it('groupNodes membungkus node dengan padding dan memakai frame induk bersama', () => {
    const nodes = [frame('F', 0, 0, 1000, 800, ['a', 'b', 'c']), shape('a', 100, 100), shape('b', 400, 100), shape('c', 100, 500)]
    const r = groupNodes(nodes, ['a', 'b'], { title: 'Baru', id: 'N' })!
    expect(r.frame.data).toMatchObject({ title: 'Baru', members: ['a', 'b'] })
    expect(rect(r.frame)).toEqual({ x1: 72, y1: 52, x2: 618, y2: 200 })
    expect(members(r.nodes, 'F')).toEqual(['c', 'N'])
    expect(r.nodes[0].id).toBe('N')
  })

  it('anggota yang induknya ikut dipilih diwakili induknya', () => {
    const nodes = [frame('G', 0, 0, 300, 200, ['a']), shape('a', 20, 50), shape('b', 500, 0)]
    expect(groupNodes(nodes, ['G', 'a', 'b'])!.frame.data.members).toEqual(['G', 'b'])
  })

  it('panah bebas tidak ikut digrup; tanpa node valid → null', () => {
    const arrow = makeNode({ kind: 'arrow' }, { x: 0, y: 0 }, 'arr')
    expect(groupNodes([arrow], ['arr'])).toBeNull()
  })

  it('ungroup menaikkan anggota ke frame induk', () => {
    const nodes = [frame('F', 0, 0, 1000, 800, ['G', 'x']), frame('G', 10, 10, 300, 300, ['a', 'b']), shape('a', 20, 50), shape('b', 20, 150), shape('x', 600, 50)]
    const out = ungroup(nodes, ['G'])
    expect(out.map((n) => n.id)).toEqual(['F', 'a', 'b', 'x'])
    expect(members(out, 'F')).toEqual(['x', 'a', 'b'])
    expect(ungroup(nodes, ['F', 'G']).filter(isFrame)).toEqual([])
  })

  it('remapMembers mengikuti id hasil paste dan membuang yang tidak ikut', () => {
    const out = remapMembers([frame('F2', 0, 0, 10, 10, ['a', 'b'])], new Map([['a', 'a2']]))
    expect(members(out, 'F2')).toEqual(['a2'])
  })

  it('frameFirst: frame di depan array, besar → kecil', () => {
    expect(frameFirst([shape('a', 0, 0), frame('S', 0, 0, 10, 10), frame('L', 0, 0, 100, 100)]).map((n) => n.id)).toEqual(['L', 'S', 'a'])
  })
})

describe('autoLayout dengan frame', () => {
  const contains = (outer: AppNode, inner: AppNode) => {
    const o = rect(outer), i = { x1: inner.position.x, y1: inner.position.y, x2: inner.position.x + (inner.width ?? 0), y2: inner.position.y + (inner.height ?? 0) }
    return i.x1 >= o.x1 && i.y1 >= o.y1 && i.x2 <= o.x2 && i.y2 <= o.y2
  }
  const overlaps = (a: AppNode, b: AppNode) => { const p = rect(a), q = rect(b); return p.x1 < q.x2 && q.x1 < p.x2 && p.y1 < q.y2 && q.y1 < p.y2 }

  it('anggota tetap di dalam frame (bersarang) dan frame tidak menimpa node lain', () => {
    const nodes: AppNode[] = [
      frame('F', 0, 0, 10, 10, ['b', 'G']), frame('G', 0, 0, 10, 10, ['c', 'loose']),
      shape('a', 0, 0), shape('b', 0, 0), shape('c', 0, 0), shape('d', 0, 0), shape('loose', 0, 0),
    ]
    const out = autoLayout(nodes, [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('a', 'd')])
    const n = (id: string) => byId(out, id)
    expect(contains(n('F'), n('b'))).toBe(true)
    expect(contains(n('F'), n('G'))).toBe(true)
    expect(contains(n('G'), n('c'))).toBe(true)
    expect(contains(n('G'), n('loose'))).toBe(true) // anggota tanpa edge tetap di dalam frame-nya
    for (const id of ['a', 'd']) expect(overlaps(n('F'), n(id))).toBe(false)
    expect(n('c').position.y - n('G').position.y).toBeGreaterThanOrEqual(48) // ruang judul
  })

  it('frame lepas dipindah ke kanan bersama isinya', () => {
    const nodes: AppNode[] = [frame('L', 500, 500, 300, 200, ['m']), shape('m', 520, 560), shape('a', 0, 0), shape('b', 0, 0)]
    const out = autoLayout(nodes, [edge('a', 'b')])
    const L = byId(out, 'L'), m = byId(out, 'm')
    expect(m.position.x - L.position.x).toBe(20)
    expect(m.position.y - L.position.y).toBe(60)
    expect(L.position.x).toBeGreaterThan(byId(out, 'a').position.x + 190)
  })

  it('edge yang menyentuh frame tidak merusak layout', () => {
    const nodes: AppNode[] = [frame('F', 0, 0, 10, 10, ['b']), shape('a', 0, 0), shape('b', 0, 0)]
    expect(() => autoLayout(nodes, [edge('a', 'b'), edge('a', 'F')])).not.toThrow()
  })
})
