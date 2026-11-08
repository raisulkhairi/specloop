import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode, SwimlaneNodeT } from '../types'
import { makeNode, nodeSize, POOL_TITLE_H } from './nodeFactory'
import { addLane, laneAt, laneBands, layoutPool, removeLane, resizeLane } from './swimlane'
import { descendants, parentMap, reassignDropped, remapMembers } from './frames'
import { autoLayout } from './layout'
import { buildSvg } from './svgExport'

const pool = (orientation: 'horizontal' | 'vertical' = 'horizontal', members: string[][] = [[], [], []], x = 0, y = 0): SwimlaneNodeT => {
  const p = makeNode({ kind: 'swimlane', orientation, lanes: members.map((_, i) => `L${i + 1}`) }, { x, y }, 'P') as SwimlaneNodeT
  p.data.lanes.forEach((l, i) => (l.members = members[i]))
  return p
}
const box = (id: string, x = 0, y = 0) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id) // 190×72
const e = (s: string, t: string): AppEdge => ({ id: `${s}-${t}`, source: s, target: t, type: 'floating' })
const lanes = (nodes: AppNode[]) => (nodes.find((n) => n.id === 'P') as SwimlaneNodeT).data.lanes.map((l) => l.members)
const at = (nodes: AppNode[], id: string) => nodes.find((n) => n.id === id)!
const center = (n: AppNode) => { const s = nodeSize(n); return { x: n.position.x + s.width / 2, y: n.position.y + s.height / 2 } }
const insideBand = (p: SwimlaneNodeT, n: AppNode, lane: number) => {
  const b = laneBands(p)[lane], s = nodeSize(n)
  return n.position.x >= b.x1 && n.position.y >= b.y1 && n.position.x + s.width <= b.x2 && n.position.y + s.height <= b.y2
}

describe('geometri lajur', () => {
  it('horizontal: lajur bertumpuk di bawah bar judul, lajur terakhir mengisi sisa', () => {
    const p = { ...pool(), height: POOL_TITLE_H + 170 * 2 + 300 }
    expect(laneBands(p).map((b) => [b.y1, b.y2])).toEqual([[36, 206], [206, 376], [376, 676]])
    expect(laneBands(p)[0].x2).toBe(960)
  })

  it('vertikal: lajur berjajar sepanjang tinggi pool', () => {
    const p = pool('vertical')
    expect(laneBands(p).map((b) => [b.x1, b.x2, b.y1])).toEqual([[0, 260, 0], [260, 520, 0], [520, 780, 0]])
  })

  it('laneAt: lajur pada titik, bar judul → lajur pertama, di luar pool → null', () => {
    const p = pool('horizontal', [[], [], []], 100, 100)
    expect(laneAt(p, { x: 300, y: 100 + 36 + 200 })?.label).toBe('L2')
    expect(laneAt(p, { x: 300, y: 110 })?.label).toBe('L1')
    expect(laneAt(p, { x: 50, y: 300 })).toBeNull()
  })
})

describe('operasi lajur', () => {
  const nodes = (): AppNode[] => [pool('horizontal', [['a'], ['b'], ['c']]), box('a', 100, 60), box('b', 100, 230), box('c', 100, 400)]

  it('resizeLane: lajur sesudahnya & isinya bergeser, pool memanjang', () => {
    const out = resizeLane(nodes(), 'P', 0, 250) // +80
    expect(at(out, 'P').height).toBe(36 + 250 + 170 + 170)
    expect([at(out, 'a').position.y, at(out, 'b').position.y, at(out, 'c').position.y]).toEqual([60, 310, 480])
    expect(resizeLane(nodes(), 'P', 0, 10)).not.toBe(nodes()) // minimal LANE_MIN
    expect((at(resizeLane(nodes(), 'P', 0, 10), 'P') as SwimlaneNodeT).data.lanes[0].size).toBe(80)
  })

  it('addLane menambah lajur kosong di akhir', () => {
    const out = addLane(nodes(), 'P', 'Baru', 'P_x')
    expect((at(out, 'P') as SwimlaneNodeT).data.lanes.map((l) => l.label)).toEqual(['L1', 'L2', 'L3', 'Baru'])
    expect(at(out, 'P').height).toBe(36 + 170 * 4)
  })

  it('removeLane: isi lajur sesudahnya naik, isi lajur terhapus keluar dari pool', () => {
    const out = removeLane(nodes(), 'P', 1)
    expect(lanes(out)).toEqual([['a'], ['c']])
    expect(at(out, 'c').position.y).toBe(230)
    expect(at(out, 'P').height).toBe(36 + 170 * 2)
    // b tidak lagi anggota; setelah drop ulang ia masuk lajur tempat ia berada
    expect(lanes(reassignDropped(out, ['b']))).toEqual([['a'], ['c', 'b']])
    expect(removeLane([pool('horizontal', [['a']]), box('a')], 'P', 0)).toHaveLength(2) // lajur terakhir tidak bisa dihapus
  })
})

describe('keanggotaan', () => {
  it('pool adalah container: parentMap, descendants, remap setelah paste', () => {
    const nodes = [pool('horizontal', [['a'], ['b'], []]), box('a'), box('b')]
    expect([...parentMap(nodes)]).toEqual([['a', 'P'], ['b', 'P']])
    expect([...descendants('P', nodes)]).toEqual(['a', 'b'])
    const re = remapMembers([{ ...nodes[0], id: 'P2' }], new Map([['a', 'a2']]))[0] as SwimlaneNodeT
    expect(re.data.lanes.map((l) => [l.id, l.members])).toEqual([['P2_l1', ['a2']], ['P2_l2', []], ['P2_l3', []]])
  })

  it('drop: masuk lajur sesuai pita, pindah lajur, keluar pool', () => {
    let nodes: AppNode[] = [pool(), box('a', 300, 250)] // pusat y=286 → lajur 2
    nodes = reassignDropped(nodes, ['a'])
    expect(lanes(nodes)).toEqual([[], ['a'], []])
    nodes = nodes.map((n) => (n.id === 'a' ? { ...n, position: { x: 300, y: 420 } } : n))
    nodes = reassignDropped(nodes, ['a'])
    expect(lanes(nodes)).toEqual([[], [], ['a']])
    nodes = nodes.map((n) => (n.id === 'a' ? { ...n, position: { x: 3000, y: 0 } } : n))
    expect(lanes(reassignDropped(nodes, ['a']))).toEqual([[], [], []])
  })
})

describe('layoutPool', () => {
  const chain = (): { nodes: AppNode[]; edges: AppEdge[] } => ({
    nodes: [pool('horizontal', [['a', 'd'], ['b', 'b2'], ['c']]), box('a'), box('b'), box('b2'), box('c'), box('d')],
    edges: [e('a', 'b'), e('a', 'b2'), e('b', 'c'), e('b2', 'c'), e('c', 'd')],
  })

  it('setiap node berada di pitanya, alur maju searah lajur, tidak ada yang bertumpuk', () => {
    const { nodes, edges } = chain()
    const L = layoutPool(nodes[0] as SwimlaneNodeT, nodes, edges)
    const placed = nodes.map((n) => (L.positions.has(n.id) ? { ...n, position: L.positions.get(n.id)! } : n))
    const p = { ...(placed[0] as SwimlaneNodeT), width: L.width, height: L.height, data: { ...(placed[0] as SwimlaneNodeT).data, lanes: (placed[0] as SwimlaneNodeT).data.lanes.map((l, i) => ({ ...l, size: L.sizes[i] })) } }
    expect(insideBand(p, at(placed, 'a'), 0)).toBe(true)
    expect(insideBand(p, at(placed, 'd'), 0)).toBe(true)
    expect(insideBand(p, at(placed, 'b'), 1)).toBe(true)
    expect(insideBand(p, at(placed, 'b2'), 1)).toBe(true)
    expect(insideBand(p, at(placed, 'c'), 2)).toBe(true)
    const x = (id: string) => center(at(placed, id)).x
    expect(x('a')).toBeLessThan(x('b'))
    expect(x('b')).toBeLessThan(x('c'))
    expect(x('c')).toBeLessThan(x('d'))
    // b & b2 satu peringkat di lajur yang sama → ditumpuk, lajur 2 lebih tebal
    expect(at(placed, 'b').position.y).not.toBe(at(placed, 'b2').position.y)
    expect(L.sizes[1]).toBeGreaterThan(L.sizes[2])
  })

  it('vertikal: alur atas → bawah, lajur sebagai kolom', () => {
    const { nodes, edges } = chain()
    const L = layoutPool(nodes[0] as SwimlaneNodeT, nodes, edges, 'vertical')
    const y = (id: string) => L.positions.get(id)!.y
    expect(y('a')).toBeLessThan(y('b'))
    expect(y('c')).toBeLessThan(y('d'))
    expect(L.positions.get('c')!.x).toBeGreaterThan(L.sizes[0] + L.sizes[1])
    expect(L.width).toBe(L.sizes.reduce((s, v) => s + v, 0))
  })
})

describe('autoLayout dengan swimlane', () => {
  it('pool jadi blok kaku: anggota tetap di lajurnya, node luar tidak menimpa pool', () => {
    const nodes: AppNode[] = [pool('horizontal', [['a'], ['b'], []], 500, 500), box('a', 600, 560), box('b', 600, 730), box('out'), box('loose', 9000, 9000)]
    const out = autoLayout(nodes, [e('out', 'a'), e('a', 'b')])
    const P = at(out, 'P') as SwimlaneNodeT
    expect(insideBand(P, at(out, 'a'), 0)).toBe(true)
    expect(insideBand(P, at(out, 'b'), 1)).toBe(true)
    const o = at(out, 'out'), s = nodeSize(P)
    const overlap = o.position.x < P.position.x + s.width && P.position.x < o.position.x + 190 && o.position.y < P.position.y + s.height && P.position.y < o.position.y + 72
    expect(overlap).toBe(false)
    expect(center(o).y).toBeLessThan(P.position.y) // out → a: di atas pool (TB)
  })
})

describe('export', () => {
  it('swimlane dirender sebagai SVG vektor dengan judul lajur', () => {
    const nodes: AppNode[] = [pool('horizontal', [['a'], [], []]), box('a', 100, 60)]
    const s = buildSvg({ nodes, edges: [] })!.svg
    for (const t of ['Proses', 'L1', 'L2', 'L3', '3 lajur']) expect(s).toContain(`>${t}<`)
    expect(s).toMatch(/transform="rotate\(-90 /)
    expect(s).not.toMatch(/#[0-9a-fA-F]{8}\b|foreignObject/)
  })
})
