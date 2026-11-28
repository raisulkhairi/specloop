import { describe, expect, it } from 'vitest'
import { placeUnpositioned } from './layout'
import { makeNode, nodeSize } from './nodeFactory'
import type { AppEdge, AppNode } from '../types'

const shape = (id: string, x = 0, y = 0) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id)
const edge = (s: string, t: string): AppEdge => ({ id: `${s}-${t}`, source: s, target: t })
const right = (n: AppNode) => n.position.x + nodeSize(n).width

describe('placeUnpositioned', () => {
  it('tanpa id → array yang sama', () => {
    const nodes = [shape('a')]
    expect(placeUnpositioned(nodes, [], [])).toBe(nodes)
  })
  it('node yang sudah berposisi tidak berubah; node baru di kanan bounding box-nya', () => {
    const nodes = [shape('a', 100, 50), shape('b', 400, 300), shape('c'), shape('d')]
    const out = placeUnpositioned(nodes, [edge('a', 'b'), edge('c', 'd')], ['c', 'd'])
    expect(out.find((n) => n.id === 'a')!.position).toEqual({ x: 100, y: 50 })
    expect(out.find((n) => n.id === 'b')!.position).toEqual({ x: 400, y: 300 })
    const maxX = right(nodes[1])
    for (const id of ['c', 'd']) expect(out.find((n) => n.id === id)!.position.x).toBeGreaterThan(maxX)
    expect(Math.min(...['c', 'd'].map((id) => out.find((n) => n.id === id)!.position.y))).toBe(50)
  })
  it('semua node baru → tersusun mulai sekitar (0,0), tidak bertumpuk', () => {
    const nodes = [shape('a'), shape('b'), shape('c')]
    const out = placeUnpositioned(nodes, [edge('a', 'b'), edge('b', 'c')], ['a', 'b', 'c'])
    const xs = out.map((n) => n.position.x), ys = out.map((n) => n.position.y)
    expect(Math.min(...xs)).toBe(0)
    expect(Math.min(...ys)).toBe(0)
    expect(new Set(out.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(3)
  })
  it('komentar baru yang menempel ke node berposisi diletakkan di sampingnya', () => {
    const a = shape('a', 500, 500)
    const c = makeNode({ kind: 'comment', target: 'a', text: 'x' }, { x: 0, y: 0 }, 'c')
    const out = placeUnpositioned([a, c], [], ['c'])
    expect(out.find((n) => n.id === 'c')!.position.x).toBeGreaterThan(right(a))
    expect(out.find((n) => n.id === 'c')!.position.y).toBe(500)
  })
})

describe('placeUnpositioned — diagram besar', () => {
  it('45 node bercabang tidak saling tumpang tindih', () => {
    const ids = Array.from({ length: 45 }, (_, i) => `n${i}`)
    const nodes = ids.map((id) => shape(id))
    // pohon bercabang 3 + beberapa edge balik
    const edges = ids.slice(1).map((id, i) => edge(ids[Math.floor(i / 3)], id)).concat([edge('n40', 'n2'), edge('n30', 'n1')])
    const out = placeUnpositioned(nodes, edges, ids)
    const boxes = out.map((n) => ({ ...n.position, ...nodeSize(n) }))
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
      expect(overlap, `${out[i].id} vs ${out[j].id}`).toBe(false)
    }
  })
})
