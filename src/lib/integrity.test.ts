import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode, CommentNodeT, FrameNodeT, SwimlaneNodeT } from '../types'
import { makeNode } from './nodeFactory'
import { pruneRefs, removeNodes } from './integrity'

const box = (id: string, x = 0, y = 0) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id)
const pool = (members: string[][], id = 'P'): SwimlaneNodeT => {
  const p = makeNode({ kind: 'swimlane', lanes: members.map((_, i) => `L${i + 1}`) }, { x: 0, y: 0 }, id) as SwimlaneNodeT
  p.data.lanes.forEach((l, i) => (l.members = members[i]))
  return p
}
const frame = (id: string, members: string[]) => makeNode({ kind: 'frame', members }, { x: 0, y: 0 }, id) as FrameNodeT
const e = (s: string, t: string): AppEdge => ({ id: `${s}-${t}`, source: s, target: t, type: 'floating' })
const lanesOf = (nodes: AppNode[], id = 'P') => (nodes.find((n) => n.id === id) as SwimlaneNodeT).data.lanes.map((l) => l.members)
const membersOf = (nodes: AppNode[], id: string) => (nodes.find((n) => n.id === id) as FrameNodeT).data.members

describe('removeNodes', () => {
  it('a deleted node leaves the lane list, its edges are deleted too', () => {
    const nodes = [pool([['a', 'b'], ['c']]), box('a'), box('b'), box('c')]
    const out = removeNodes(nodes, [e('a', 'b'), e('b', 'c'), e('a', 'c')], ['b'])
    expect(lanesOf(out.nodes)).toEqual([['a'], ['c']])
    expect(out.edges.map((x) => x.id)).toEqual(['a-c'])
    expect(out.nodes.map((n) => n.id)).toEqual(['P', 'a', 'c'])
  })

  it('frame members & comment targets are cleaned up', () => {
    const c = makeNode({ kind: 'comment', target: 'a', text: 'check' }, { x: 0, y: 0 }, 'c1') as CommentNodeT
    const out = removeNodes([frame('F', ['a', 'b']), box('a'), box('b'), c], [], ['a'])
    expect(membersOf(out.nodes, 'F')).toEqual(['b'])
    expect((out.nodes.find((n) => n.id === 'c1') as CommentNodeT).data).not.toHaveProperty('target')
  })

  it('deleted swimlane: its contents stay and move to its parent frame', () => {
    const nodes = [frame('F', ['P']), pool([['a'], ['b']]), box('a'), box('b')]
    const out = removeNodes(nodes, [e('a', 'b')], ['P'])
    expect(out.nodes.map((n) => n.id).sort()).toEqual(['F', 'a', 'b'])
    expect(membersOf(out.nodes, 'F').sort()).toEqual(['a', 'b'])
    expect(out.edges).toHaveLength(1)
  })

  it('deleted nested frame: its members move up to the outer frame', () => {
    const out = removeNodes([frame('OUT', ['IN']), frame('IN', ['a']), box('a')], [], ['IN'])
    expect(membersOf(out.nodes, 'OUT')).toEqual(['a'])
  })

  it('deleting a container together with its contents leaves no ids behind', () => {
    const out = removeNodes([frame('F', ['P']), pool([['a'], []]), box('a')], [], ['P', 'a'])
    expect(membersOf(out.nodes, 'F')).toEqual([])
  })
})

describe('pruneRefs', () => {
  it('drops missing ids, duplicates, self references, and nodes that appear in two lanes of one pool', () => {
    const nodes = [pool([['a', 'ghost', 'a', 'P'], ['a', 'b']]), frame('F', ['F', 'b', 'b', 'x']), box('a'), box('b')]
    const out = pruneRefs(nodes, [e('a', 'ghost')])
    expect(lanesOf(out.nodes)).toEqual([['a'], ['b']])
    expect(membersOf(out.nodes, 'F')).toEqual(['b'])
    expect(out.edges).toEqual([])
  })

  it('already-clean data is returned as is (same reference)', () => {
    const nodes = [pool([['a'], ['b']]), box('a'), box('b')]
    const edges = [e('a', 'b')]
    const out = pruneRefs(nodes, edges)
    expect(out.nodes).toBe(nodes)
    expect(out.edges).toBe(edges)
  })
})
