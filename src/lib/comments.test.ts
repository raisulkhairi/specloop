import { describe, expect, it } from 'vitest'
import type { AppNode, CommentData } from '../types'
import { addReply, besideTarget, COMMENT_GAP, COMMENT_MAX_GAP, editMessage, followTargets, pointerLine, removeMessage, timeLabel } from './comments'
import { makeNode } from './nodeFactory'
import { autoLayout } from './layout'

const shape = (id: string, x: number, y: number) => makeNode({ kind: 'shape', shape: 'process', label: id }, { x, y }, id)
const comment = (id: string, target: string | undefined, x = 0, y = 0, height = 120) =>
  ({ ...makeNode({ kind: 'comment', target, text: 'check this' }, { x, y }, id), height }) as AppNode

describe('thread', () => {
  it('a new comment with text holds one message', () => {
    const c = comment('c', 'a')
    expect(c.type).toBe('comment')
    if (c.type !== 'comment') return
    expect(c.data.thread).toHaveLength(1)
    expect(c.data.thread[0]).toMatchObject({ text: 'check this' })
    expect(c.data.resolved).toBe(false)
  })
  it('a reply adds a message and reopens a resolved thread; empty text is ignored', () => {
    const d: CommentData = { resolved: true, thread: [] }
    const r = addReply(d, '  ok, change it  ')
    expect(r.thread.map((m) => m.text)).toEqual(['ok, change it'])
    expect(r.resolved).toBe(false)
    expect(addReply(d, '   ')).toBe(d)
  })
})

describe('placement', () => {
  it('to the right of the target; a second comment stacks below the first', () => {
    const a = shape('a', 100, 50)
    const first = besideTarget(a, [a])
    expect(first).toEqual({ x: 100 + (a.width ?? 0) + COMMENT_GAP, y: 50 })
    const c1 = comment('c1', 'a', first.x, first.y, 120)
    expect(besideTarget(a, [a, c1])).toEqual({ x: first.x, y: 50 + 120 + 16 })
  })
  it('auto layout moves a comment with its target, not into the loose-node pile', () => {
    const nodes = [shape('a', 0, 0), shape('b', 0, 0), comment('c', 'b', 5000, 5000)]
    const out = autoLayout(nodes, [{ id: 'e', source: 'a', target: 'b' }])
    const b = out.find((n) => n.id === 'b')!, c = out.find((n) => n.id === 'c')!
    expect(c.position).toEqual({ x: b.position.x + (b.width ?? 0) + COMMENT_GAP, y: b.position.y })
  })
})

describe('pointer line & time', () => {
  it('from the comment edge to the target edge; no line when they overlap', () => {
    expect(pointerLine({ x: 300, y: 0, w: 100, h: 50 }, { x: 0, y: 0, w: 100, h: 50 })).toEqual({ x1: 0, y1: 25, x2: -200, y2: 25 })
    expect(pointerLine({ x: 50, y: 0, w: 100, h: 50 }, { x: 0, y: 0, w: 100, h: 50 })).toBeNull()
  })
  it('relative time label', () => {
    const now = new Date(2026, 10, 9, 15, 30).getTime()
    expect(timeLabel(now - 10_000, now)).toBe('just now')
    expect(timeLabel(now - 5 * 60_000, now)).toBe('5 min')
    expect(timeLabel(new Date(2026, 10, 9, 9, 5).getTime(), now)).toBe('09.05')
  })
})

describe('edit & delete own messages', () => {
  const base = (): CommentData => {
    const d = addReply(addReply({ resolved: false, thread: [] }, 'missing validation', 1), 'ok, adding it', 2)
    return d
  }
  it('edit message: new text + editedAt; unknown id / empty text / same text → unchanged', () => {
    const d = base()
    const [, me] = d.thread
    const e = editMessage(d, me.id, '  add a locked branch ', 99)
    expect(e.thread[1]).toMatchObject({ text: 'add a locked branch', editedAt: 99, at: 2 })
    expect(editMessage(d, 'missing', 'change')).toBe(d)
    expect(editMessage(d, me.id, '   ')).toBe(d)
    expect(editMessage(d, me.id, 'ok, adding it')).toBe(d)
  })
  it('delete message; unknown id → unchanged; empty thread → null', () => {
    const d = base()
    const [first, second] = d.thread
    expect(removeMessage(d, second.id)!.thread.map((m) => m.id)).toEqual([first.id])
    expect(removeMessage(d, 'missing')).toBe(d)
    const solo = addReply({ resolved: false, thread: [] }, 'note')
    expect(removeMessage(solo, solo.thread[0].id)).toBeNull()
  })
})

describe('comments stay close to their element', () => {
  const at = (nodes: AppNode[], id: string) => nodes.find((n) => n.id === id)!.position
  const pin = (id: string, target: string, x: number, y: number) => makeNode({ kind: 'comment', target, text: 'x' }, { x, y }, id)
  it('element moved → comment moves by the same amount', () => {
    const before = [shape('a', 0, 0), pin('c', 'a', 230, 0)]
    const after = followTargets(before, [shape('a', 500, 300), before[1]])
    expect(at(after, 'c')).toEqual({ x: 730, y: 300 })
  })
  it('pin dragged far away → stops at COMMENT_MAX_GAP from the element edge', () => {
    const a = shape('a', 0, 0) // 190×72
    const before = [a, pin('c', 'a', 230, 0)]
    const after = followTargets(before, [a, pin('c', 'a', 2000, -900)])
    expect(at(after, 'c')).toEqual({ x: 190 + COMMENT_MAX_GAP, y: -COMMENT_MAX_GAP - 36 })
  })
  it('within the limit → unchanged (same array); loose comments are not limited', () => {
    const nodes = [shape('a', 0, 0), pin('c', 'a', 230, 0), makeNode({ kind: 'comment', text: 'free' }, { x: 5000, y: 5000 }, 'free')]
    expect(followTargets(nodes, nodes)).toBe(nodes)
  })
  it('old document with a comment already far away → pulled closer', () => {
    const nodes = [shape('a', 0, 0), pin('c', 'a', 3000, 40)]
    expect(at(followTargets(nodes, nodes), 'c')).toEqual({ x: 190 + COMMENT_MAX_GAP, y: 40 })
  })
})
