import { describe, expect, it } from 'vitest'
import type { AppNode } from '../types'
import { parseSql, rowCenter } from '../../shared/erd'
import { buildErd, canvasErd, tableSql } from './erdCanvas'
import { routeEdges } from './router'
import { toEdgeIn } from './edgeInput'
import { crowFoot, relationEnds } from './crowfoot'
import { buildSvg } from './svgExport'
import { nodeSize } from './nodeFactory'

const SQL = `CREATE TABLE users (id bigint PRIMARY KEY, email text NOT NULL UNIQUE);
CREATE TABLE orders (id bigint PRIMARY KEY, note text, user_id bigint NOT NULL REFERENCES users(id));`
function schema() {
  const r = parseSql(SQL)
  if (!r.ok) throw new Error(r.error)
  return buildErd(r.tables, r.relations, new Set(['tbl_users']))
}

describe('buildErd / canvasErd', () => {
  it('id unik, relasi menempel ke kolom, gaya relasi tanpa kepala panah', () => {
    const { nodes, edges, ids } = schema()
    expect(nodes.map((n) => n.id)).toEqual([expect.stringMatching(/^tbl_users_/), 'tbl_orders'])
    expect(ids.get('orders')).toBe('tbl_orders')
    const [e] = edges
    const orders = nodes[1], users = nodes[0]
    expect(e.source).toBe(orders.id)
    expect(e.data).toMatchObject({ relation: 'n-1', arrow: 'none', sourceColumn: orders.data.columns[2].id, targetColumn: users.data.columns[0].id })
    expect(nodeSize(orders).height).toBe(38 + 3 * 28 + 6)
  })

  it('canvas → SQL round-trip setara dengan SQL asal', () => {
    const { nodes, edges } = schema()
    const sql = tableSql(nodes, edges)
    expect(sql).toContain('user_id bigint NOT NULL')
    expect(sql).toContain('FOREIGN KEY (user_id) REFERENCES users(id)')
    expect(canvasErd(nodes, edges, [nodes[0].id]).relations).toEqual([]) // hanya tabel users → relasi orders tidak ikut
  })
})

describe('router: relasi menempel di baris kolom', () => {
  it('titik ujung tepat di baris FK & PK, di sisi kiri/kanan', () => {
    const { nodes, edges } = schema()
    const [users, orders] = nodes
    const placed: AppNode[] = [{ ...orders, position: { x: 0, y: 0 } }, { ...users, position: { x: 500, y: 200 } }]
    const rects = placed.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, w: nodeSize(n).width, h: nodeSize(n).height, shape: 'table' }))
    const route = routeEdges(rects, edges.map((e) => toEdgeIn(e, placed))).get(edges[0].id)!
    const start = route.points[0], end = route.points[route.points.length - 1]
    expect(start).toEqual({ x: nodeSize(orders).width, y: rowCenter(2) }) // orders.user_id (baris ke-3), sisi kanan
    expect(end).toEqual({ x: 500, y: 200 + rowCenter(0) }) // users.id, sisi kiri
    expect([route.sourceSide, route.targetSide]).toEqual(['right', 'left'])
  })
})

describe("crow's foot", () => {
  it('satu = dua garis, banyak = tiga kaki + garis, opsional = lingkaran', () => {
    const one = crowFoot({ x: 100, y: 50 }, { x: 1, y: 0 }, false, false)
    expect(one.d.match(/M/g)).toHaveLength(2)
    expect(one.circle).toBeUndefined()
    const many = crowFoot({ x: 100, y: 50 }, { x: 1, y: 0 }, true, false)
    expect(many.d.match(/M/g)).toHaveLength(4)
    expect(many.d).toContain('M87 50L100 43') // kaki dari 13px di luar tabel ke tepi
    const opt = crowFoot({ x: 100, y: 50 }, { x: 1, y: 0 }, true, true)
    expect(opt.circle).toEqual({ cx: 81, cy: 50, r: 4 })
    const [s, t] = relationEnds('n-1', true, { x: 0, y: 0 }, { x: -1, y: 0 }, { x: 9, y: 0 }, { x: 1, y: 0 })
    expect(s.d.match(/M/g)).toHaveLength(3) // banyak + opsional (lingkaran, tanpa garis)
    expect(t.d.match(/M/g)).toHaveLength(2) // satu
  })
})

describe('export SVG', () => {
  it('tabel & relasi digambar vektor (kolom, tipe, ujung crow\'s foot)', () => {
    const { nodes, edges } = schema()
    const placed: AppNode[] = [{ ...nodes[0], position: { x: 500, y: 0 } }, nodes[1]]
    const s = buildSvg({ nodes: placed, edges })!.svg
    for (const t of ['>users<', '>orders<', '>user_id<', '>bigint<', '>UQ<', '>?<']) expect(s).toContain(t)
    expect(s.match(/stroke-linecap="round"/g)!.length).toBeGreaterThan(2)
    expect(s).not.toMatch(/#[0-9a-fA-F]{8}\b|foreignObject|<marker/)
  })
})
