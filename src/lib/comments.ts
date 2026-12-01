/**
 * "Comment" element: a note thread on the canvas, optionally attached to one node.
 * Pure functions (no React/store) so they can be tested and shared by the node and layout.
 */
import type { AppNode, CommentData, CommentMsg } from '../types'
import { uid } from './id'
import { nodeSize } from './nodeFactory'

/** distance of a comment from the commented node */
export const COMMENT_GAP = 40
/** max distance of the comment pin from the commented node's edge (the pin can't go farther than this) */
export const COMMENT_MAX_GAP = 64
/** comment pin size before React Flow measures it */
const PIN = 36

/** Message written by Claude (`author: "claude"`); every other message is the developer's. */
export const isClaudeMsg = (m: CommentMsg) => m.author === 'claude'

export const commentMsg = (text: string, at = Date.now()): CommentMsg => ({ id: uid('m'), text: text.trim(), at })

export function addReply(d: CommentData, text: string, at = Date.now()): CommentData {
  if (!text.trim()) return d
  // a new reply reopens a resolved comment
  return { ...d, resolved: false, thread: [...d.thread, commentMsg(text, at)] }
}

/** Change a message's text. Empty / unchanged text → data as is. */
export function editMessage(d: CommentData, msgId: string, text: string, at = Date.now()): CommentData {
  const t = text.trim()
  const m = d.thread.find((x) => x.id === msgId)
  if (!m || !t || t === m.text) return d
  return { ...d, thread: d.thread.map((x) => (x.id === msgId ? { ...x, text: t, editedAt: at } : x)) }
}

/** Delete a message. `null` = thread became empty → the comment should be deleted. */
export function removeMessage(d: CommentData, msgId: string): CommentData | null {
  const m = d.thread.find((x) => x.id === msgId)
  if (!m) return d
  const thread = d.thread.filter((x) => x.id !== msgId)
  return thread.length ? { ...d, thread } : null
}

/** Comment position to the right of the target node; stacked downward when the target already has other comments. */
export function besideTarget(target: AppNode, nodes: AppNode[], self?: string): { x: number; y: number } {
  const s = nodeSize(target)
  const x = target.position.x + s.width + COMMENT_GAP
  let y = target.position.y
  const others = nodes
    .filter((n) => n.type === 'comment' && n.id !== self && n.data.target === target.id)
    .sort((a, b) => a.position.y - b.position.y)
  for (const o of others) {
    const h = nodeSize(o).height
    if (o.position.y < y + 60 && o.position.y + h > y - 10) y = o.position.y + h + 16
  }
  return { x, y }
}

/** Pin position is clamped to at most COMMENT_MAX_GAP from the target's edge (the pin may touch / overlap the target). */
export function clampNearTarget(pin: { x: number; y: number; w: number; h: number }, t: { x: number; y: number; w: number; h: number }): { x: number; y: number } {
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
  return {
    x: clamp(pin.x, t.x - COMMENT_MAX_GAP - pin.w, t.x + t.w + COMMENT_MAX_GAP),
    y: clamp(pin.y, t.y - COMMENT_MAX_GAP - pin.h, t.y + t.h + COMMENT_MAX_GAP),
  }
}

/**
 * A comment sticks to its target node:
 * 1. target moves (the comment itself doesn't) → the comment shifts by the same amount
 * 2. then the comment position is clamped to stay near the target (clampNearTarget)
 * `prev` = nodes before the change. Returns the SAME array when nothing changed.
 */
export function followTargets(prev: AppNode[], next: AppNode[]): AppNode[] {
  if (!next.some((n) => n.type === 'comment' && n.data.target)) return next
  const before = new Map(prev.map((n) => [n.id, n.position]))
  const byId = new Map(next.map((n) => [n.id, n]))
  let changed = false
  const out = next.map((c) => {
    if (c.type !== 'comment' || !c.data.target) return c
    const t = byId.get(c.data.target)
    if (!t) return c
    let pos = c.position
    const tb = before.get(t.id), cb = before.get(c.id)
    const selfMoved = cb && (cb.x !== c.position.x || cb.y !== c.position.y)
    if (tb && !selfMoved && (tb.x !== t.position.x || tb.y !== t.position.y)) {
      pos = { x: pos.x + t.position.x - tb.x, y: pos.y + t.position.y - tb.y }
    }
    const ts = nodeSize(t)
    const pin = { x: pos.x, y: pos.y, w: c.measured?.width ?? PIN, h: c.measured?.height ?? PIN }
    pos = clampNearTarget(pin, { x: t.position.x, y: t.position.y, w: ts.width, h: ts.height })
    if (pos.x === c.position.x && pos.y === c.position.y) return c
    changed = true
    return { ...c, position: pos }
  })
  return changed ? out : next
}

/** Short time text: "just now", "5 min", "14.05", or "9 Nov". */
export function timeLabel(at: number, now = Date.now()): string {
  const s = Math.round((now - at) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`
  const d = new Date(at), n = new Date(now)
  if (d.toDateString() === n.toDateString()) return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Pointer line: nearest point on each box's edge (comment → target), coordinates relative to the comment. */
export function pointerLine(
  c: { x: number; y: number; w: number; h: number },
  t: { x: number; y: number; w: number; h: number },
): { x1: number; y1: number; x2: number; y2: number } | null {
  // overlapping → no line needed
  if (c.x < t.x + t.w && c.x + c.w > t.x && c.y < t.y + t.h && c.y + c.h > t.y) return null
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
  const tc = { x: t.x + t.w / 2, y: t.y + t.h / 2 }, cc = { x: c.x + c.w / 2, y: c.y + c.h / 2 }
  const p1 = { x: clamp(tc.x, c.x, c.x + c.w), y: clamp(tc.y, c.y, c.y + c.h) }
  const p2 = { x: clamp(cc.x, t.x, t.x + t.w), y: clamp(cc.y, t.y, t.y + t.h) }
  return { x1: p1.x - c.x, y1: p1.y - c.y, x2: p2.x - c.x, y2: p2.y - c.y }
}
