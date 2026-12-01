import { describe, expect, it } from 'vitest'
import { edgeLabelSize, placeUnpositioned } from './layout'
import { makeNode, nodeSize } from './nodeFactory'
import type { AppEdge, AppNode } from '../types'

const shape = (id: string, x = 0, y = 0) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id)
const edge = (s: string, t: string): AppEdge => ({ id: `${s}-${t}`, source: s, target: t })
const right = (n: AppNode) => n.position.x + nodeSize(n).width

describe('placeUnpositioned', () => {
  it('no ids → the same array', () => {
    const nodes = [shape('a')]
    expect(placeUnpositioned(nodes, [], [])).toBe(nodes)
  })
  it('already-positioned nodes are unchanged; new nodes go right of their bounding box', () => {
    const nodes = [shape('a', 100, 50), shape('b', 400, 300), shape('c'), shape('d')]
    const out = placeUnpositioned(nodes, [edge('a', 'b'), edge('c', 'd')], ['c', 'd'])
    expect(out.find((n) => n.id === 'a')!.position).toEqual({ x: 100, y: 50 })
    expect(out.find((n) => n.id === 'b')!.position).toEqual({ x: 400, y: 300 })
    const maxX = right(nodes[1])
    for (const id of ['c', 'd']) expect(out.find((n) => n.id === id)!.position.x).toBeGreaterThan(maxX)
    expect(Math.min(...['c', 'd'].map((id) => out.find((n) => n.id === id)!.position.y))).toBe(50)
  })
  it('all nodes new → arranged starting around (0,0), not overlapping', () => {
    const nodes = [shape('a'), shape('b'), shape('c')]
    const out = placeUnpositioned(nodes, [edge('a', 'b'), edge('b', 'c')], ['a', 'b', 'c'])
    const xs = out.map((n) => n.position.x), ys = out.map((n) => n.position.y)
    expect(Math.min(...xs)).toBe(0)
    expect(Math.min(...ys)).toBe(0)
    expect(new Set(out.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(3)
  })
  it('a new comment attached to a positioned node is placed beside it', () => {
    const a = shape('a', 500, 500)
    const c = makeNode({ kind: 'comment', target: 'a', text: 'x' }, { x: 0, y: 0 }, 'c')
    const out = placeUnpositioned([a, c], [], ['c'])
    expect(out.find((n) => n.id === 'c')!.position.x).toBeGreaterThan(right(a))
    expect(out.find((n) => n.id === 'c')!.position.y).toBe(500)
  })
})

describe('placeUnpositioned — large diagram', () => {
  it('45 branching nodes do not overlap each other', () => {
    const ids = Array.from({ length: 45 }, (_, i) => `n${i}`)
    const nodes = ids.map((id) => shape(id))
    // 3-way branching tree + a few back edges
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

describe('autoLayout: frames without edges', () => {
  const api = (id: string, height: number) => ({ ...makeNode({ kind: 'shape', shape: 'process', label: id }, { x: 0, y: 0 }, id), width: 440, height }) as AppNode
  const frame = (id: string, members: string[]) => makeNode({ kind: 'frame', title: id, members }, { x: 0, y: 0 }, id)
  const at = (out: AppNode[], id: string) => out.find((n) => n.id === id)!
  const overlap = (a: AppNode, b: AppNode) => {
    const sa = nodeSize(a), sb = nodeSize(b)
    return a.position.x < b.position.x + sb.width && b.position.x < a.position.x + sa.width && a.position.y < b.position.y + sb.height && b.position.y < a.position.y + sa.height
  }

  it('members sit side by side inside a frame that fits them; frames do not overlap', () => {
    const nodes = [api('a1', 600), api('a2', 300), api('a3', 400), api('b1', 500), api('b2', 200), frame('fa', ['a1', 'a2', 'a3']), frame('fb', ['b1', 'b2'])]
    const out = placeUnpositioned(nodes, [], nodes.map((n) => n.id))
    const a = ['a1', 'a2', 'a3'].map((id) => at(out, id))
    expect(new Set(a.map((n) => n.position.y)).size).toBe(1)
    expect(a[0].position.x).toBeLessThan(a[1].position.x)
    expect(a[1].position.x).toBeLessThan(a[2].position.x)
    for (const [f, ms] of [['fa', ['a1', 'a2', 'a3']], ['fb', ['b1', 'b2']]] as const) {
      const fr = at(out, f), s = nodeSize(fr)
      for (const m of ms) {
        const n = at(out, m), ns = nodeSize(n)
        expect(n.position.x).toBeGreaterThan(fr.position.x)
        expect(n.position.y).toBeGreaterThan(fr.position.y)
        expect(n.position.x + ns.width).toBeLessThan(fr.position.x + s.width)
        expect(n.position.y + ns.height).toBeLessThan(fr.position.y + s.height)
      }
    }
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const p = out[i], q = out[j]
      if (p.type === 'frame' || q.type === 'frame') continue
      expect(overlap(p, q), `${p.id} overlaps ${q.id}`).toBe(false)
    }
    expect(overlap(at(out, 'fa'), at(out, 'fb'))).toBe(false)
  })

  it('frames sit side by side, members stay in one row (tall sequences too)', () => {
    const nodes = [api('s1', 1300), api('s2', 1000), api('s3', 1000), api('s4', 800), frame('f1', ['s1']), frame('f2', ['s2']), frame('f3', ['s3', 's4'])]
    const out = placeUnpositioned(nodes, [], nodes.map((n) => n.id))
    const f = ['f1', 'f2', 'f3'].map((id) => at(out, id))
    expect(new Set(f.map((n) => n.position.y)).size).toBe(1)
    expect(f[0].position.x + nodeSize(f[0]).width).toBeLessThan(f[1].position.x)
    expect(f[1].position.x + nodeSize(f[1]).width).toBeLessThan(f[2].position.x)
    expect(at(out, 's3').position.y).toBe(at(out, 's4').position.y)
  })
})

describe('autoLayout: edge labels', () => {
  it('a labelled edge gets room for its label between source and target', () => {
    const label = 'initiate e-wallet failed (?state=...)'
    const nodes = [shape('a'), shape('b')]
    const plain = placeUnpositioned(nodes, [edge('a', 'b')], ['a', 'b'])
    const labelled = placeUnpositioned(nodes, [{ ...edge('a', 'b'), label }], ['a', 'b'])
    const gap = (out: AppNode[]) => out[1].position.y - (out[0].position.y + nodeSize(out[0]).height)
    expect(gap(labelled)).toBeGreaterThanOrEqual(gap(plain) + edgeLabelSize(label).height / 2)
  })
})
