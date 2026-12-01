import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useInternalNode, useReactFlow, type NodeProps } from '@xyflow/react'
import { Check, CornerDownLeft, MapPin, MessageSquare, Pencil, RotateCcw, Sparkles, Trash2, User, X } from 'lucide-react'
import type { CommentMsg, CommentNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'
import { addReply, editMessage, isClaudeMsg, pointerLine, removeMessage, timeLabel } from '../lib/comments'
import { nodeLabel } from '../lib/presentation'
import { useWheelScroll } from './useWheelScroll'
import { useElementRefs } from '../components/useElementRefs'
import { MentionChip } from '../components/Mention'
import { decodeMentions, parseMentions, type Mention } from '../lib/mentions'
import { toast } from '../components/Toast'

/** delay before the card closes after the cursor leaves (so you can move from pin to card) */
const CLOSE_DELAY = 180
/** max height of the reply box (±6 rows); beyond that its content scrolls */
const INPUT_MAX_H = 120

/**
 * Comment on the canvas, like comment pins in Figma:
 * - default: pin (+ message count, ✓ when resolved) — node is pin-sized
 * - hover pin → thread card appears beside it; click (selected) → card stays open
 * - dashed line points to the commented node
 */
function CommentNodeImpl({ id, data, selected }: NodeProps<CommentNodeT>) {
  const [draft, setDraft] = useState('')
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false) // reply box in use → keep the card open
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // paste element link → @Label, saved as @[Label](id)
  const refs = useElementRefs({ value: draft, setValue: setDraft, inputRef })
  // scrolling over a comment: scroll the message list while possible, otherwise pan the canvas (not `nowheel`)
  const rootRef = useRef<HTMLDivElement>(null)
  useWheelScroll(rootRef)
  const { fitView } = useReactFlow()
  const self = useInternalNode(id)
  const target = useInternalNode(data.target ?? '')
  const targetNode = useDocStore((s) => (data.target ? s.nodes.find((n) => n.id === data.target) : undefined))
  const [, tick] = useState(0)

  const open = hover || selected || focused
  // relative time ("5 min") refreshed every minute
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60_000); return () => clearInterval(t) }, [])
  // card opened / new message → scroll to the latest message
  useEffect(() => { if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight }) }, [open, data.thread.length])
  useEffect(() => () => clearTimeout(closeTimer.current), [])
  // reply box grows with its content up to INPUT_MAX_H, then scrolls
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, INPUT_MAX_H)}px` // +2 = top & bottom border
    el.style.overflowY = el.scrollHeight + 2 > INPUT_MAX_H ? 'auto' : 'hidden'
  }, [draft, open])

  const enter = () => { clearTimeout(closeTimer.current); setHover(true) }
  const leave = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setHover(false), CLOSE_DELAY) }

  const save = (next: typeof data) => {
    const st = useDocStore.getState()
    st.snapshot()
    st.updateNodeData(id, next)
  }
  // editing uses the same input box as replies; the reply draft is stashed and restored afterwards
  const [editingMsg, setEditingMsg] = useState<string | null>(null)
  const stash = useRef<{ draft: string; refs: Mention[] } | null>(null)
  const startEdit = (m: CommentMsg) => {
    if (!editingMsg) stash.current = { draft, refs: decodeMentions(refs.encode(draft)).refs }
    const d = decodeMentions(m.text)
    setEditingMsg(m.id)
    setDraft(d.text)
    refs.load(d.refs)
    requestAnimationFrame(() => { const el = inputRef.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } })
  }
  const endEdit = () => {
    setEditingMsg(null)
    setDraft(stash.current?.draft ?? '')
    refs.load(stash.current?.refs ?? [])
    stash.current = null
  }
  const saveEdit = () => {
    if (!editingMsg) return
    const text = refs.encode(draft).trim()
    if (!text) return
    const next = editMessage(data, editingMsg, text)
    if (next !== data) save(next)
    endEdit()
  }
  /** delete own message; last message → the comment is deleted too (all undoable) */
  const deleteMsg = (msgId: string) => {
    if (editingMsg === msgId) endEdit()
    const next = removeMessage(data, msgId)
    if (next) { save(next); toast('Message deleted — Ctrl+Z to undo', 'info'); return }
    const st = useDocStore.getState()
    st.snapshot()
    st.setGraph(st.nodes.filter((n) => n.id !== id), st.edges)
    toast('Comment deleted — Ctrl+Z to undo', 'info')
  }
  const reply = () => {
    // intact @Label → @[Label](id)
    const text = refs.encode(draft).trim()
    if (!text) return
    save(addReply(data, text))
    setDraft('')
    refs.reset()
  }
  const resolved = data.resolved

  // pointer line to the target (coordinates relative to the pin)
  const line = self && target && self.measured.width && target.measured.width
    ? pointerLine(
      { x: self.internals.positionAbsolute.x, y: self.internals.positionAbsolute.y, w: self.measured.width, h: self.measured.height ?? 0 },
      { x: target.internals.positionAbsolute.x, y: target.internals.positionAbsolute.y, w: target.measured.width, h: target.measured.height ?? 0 },
    )
    : null

  return (
    <>
      <FloatingToolbar id={id} selected={selected} embed={false}>
        {resolved
          ? <IconBtn title="Reopen" onClick={() => save({ ...data, resolved: false })}><span className="flex items-center gap-1 text-xs"><RotateCcw size={13} />Reopen</span></IconBtn>
          : <IconBtn title="Mark as resolved" onClick={() => save({ ...data, resolved: true })} className="text-ok"><span className="flex items-center gap-1 text-xs"><Check size={13} />Resolve</span></IconBtn>}
      </FloatingToolbar>
      {line && (
        <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" style={{ zIndex: -1 }}>
          <line {...line} stroke="#a78bfa" strokeOpacity={resolved ? 0.25 : open ? 0.85 : 0.5} strokeWidth={1.5} strokeDasharray="4 4" />
          <circle cx={line.x2} cy={line.y2} r={3.5} fill="#a78bfa" fillOpacity={resolved ? 0.3 : 0.9} />
        </svg>
      )}
      <div ref={rootRef} className="relative" onMouseEnter={enter} onMouseLeave={leave}>
        <Pin count={data.thread.length} resolved={resolved} active={open} />

        {open && (
          // card floats to the right of the pin; left padding = hover bridge from pin to card
          <div className="absolute left-full top-0 w-[300px] pl-2" onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false) }}>
            <div
              className="w-full overflow-hidden rounded-xl border bg-[#141823] shadow-2xl shadow-black/60"
              style={{ borderColor: selected ? '#a78bfa' : resolved ? '#2a3142' : '#7c3aed88' }}
            >
              <div className="flex items-center gap-2 border-b border-line bg-violet/10 px-3 py-2">
                <MessageSquare size={14} className="shrink-0 text-violet-soft" />
                <span className="text-[12.5px] font-semibold text-ink">Comment</span>
                {resolved && <span className="rounded bg-ok/15 px-1.5 font-mono text-[10px] text-ok">resolved</span>}
                {data.target && (
                  <button
                    title={targetNode ? 'Show the commented element' : 'The commented element has been deleted'}
                    disabled={!targetNode}
                    onClick={() => targetNode && fitView({ nodes: [{ id: targetNode.id }, { id }], padding: 0.3, duration: 400 })}
                    className="nodrag ml-auto flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted hover:bg-card-hi hover:text-ink disabled:cursor-default disabled:line-through disabled:opacity-60"
                  >
                    <MapPin size={11} className="shrink-0" />
                    <span className="truncate">{targetNode ? nodeLabel(targetNode).replace(/\s+/g, ' ') : 'deleted'}</span>
                  </button>
                )}
              </div>

              <div ref={listRef} className="scroll-comment max-h-[280px] space-y-3 overflow-y-auto py-2.5 pl-3 pr-1.5">
                {data.thread.length === 0 && <div className="text-[12px] text-dim">No messages yet. Write a comment below.</div>}
                {data.thread.map((m) => (
                  <div key={m.id} className={`group/msg -mx-1.5 flex gap-2 rounded-lg px-1.5 transition-colors ${editingMsg === m.id ? 'bg-violet/15 ring-1 ring-violet/40' : ''}`}>
                    <Avatar size={24} claude={isClaudeMsg(m)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        {isClaudeMsg(m) ? (
                          <>
                            <span className="text-[12px] font-semibold text-violet-soft">Claude</span>
                            <span className="self-center rounded bg-violet/20 px-1 font-mono text-[9.5px] font-semibold leading-[15px] text-violet-soft" title="Written by AI">AI</span>
                          </>
                        ) : (
                          <span className="text-[12px] font-semibold text-ink">You</span>
                        )}
                        <span className="font-mono text-[10px] text-dim">{timeLabel(m.at)}</span>
                        {m.editedAt && <span className="font-mono text-[10px] text-dim" title={`Edited ${timeLabel(m.editedAt)}`}>(edited)</span>}
                        {editingMsg !== m.id && (
                          <span className="ml-auto flex gap-0.5 opacity-0 transition group-hover/msg:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                            {!isClaudeMsg(m) && <button title="Edit message" aria-label="Edit message" onClick={() => startEdit(m)} className="nodrag rounded p-1 text-dim hover:bg-card-hi hover:text-ink"><Pencil size={11} /></button>}
                            <button title="Delete message" aria-label="Delete message" onClick={() => deleteMsg(m.id)} className="nodrag rounded p-1 text-dim hover:bg-bad/15 hover:text-bad"><Trash2 size={11} /></button>
                          </span>
                        )}
                      </div>
                      <div className="nodrag cursor-text select-text whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-ink/85">
                        {parseMentions(m.text).map((seg, i) => ('mention' in seg ? <MentionChip key={i} mention={seg.mention} /> : <span key={i}>{seg.text}</span>))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-line p-2">
                {editingMsg && (
                  <div className="mb-1.5 flex items-center gap-1.5 px-0.5 text-[11px] text-violet-soft">
                    <Pencil size={11} />
                    <span className="whitespace-nowrap font-medium">Editing message</span>
                    <span className="min-w-0 truncate font-mono text-[10px] text-dim">Enter · Esc</span>
                    <button title="Cancel editing (Esc)" aria-label="Cancel editing" onClick={endEdit} className="nodrag ml-auto rounded p-0.5 text-dim hover:bg-card-hi hover:text-ink"><X size={12} /></button>
                  </div>
                )}
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={(e) => { refs.onPaste(e) }}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (editingMsg) saveEdit(); else reply() }
                    if (e.key === 'Escape') { if (editingMsg) { e.preventDefault(); endEdit() } else (e.target as HTMLTextAreaElement).blur() }
                  }}
                  rows={1}
                  placeholder={data.thread.length ? 'Reply… (paste an element link to reference it)' : 'Write a comment…'}
                  className={`scroll-comment nodrag block w-full resize-none rounded-lg border bg-bg py-1.5 pl-2.5 pr-1 text-[12.5px] leading-[1.5] text-ink outline-none placeholder:text-dim focus:border-violet/70 ${editingMsg ? 'border-violet/60' : 'border-line'}`}
                />
                {editingMsg ? (
                  <div className="mt-1.5 flex items-center justify-end gap-1.5">
                    <button onClick={endEdit} className="nodrag rounded-md border border-line px-2 py-1 text-[11.5px] text-muted hover:bg-card-hi hover:text-ink">Cancel</button>
                    <button onClick={saveEdit} disabled={!draft.trim()} title="Save changes (Enter)" className="nodrag flex items-center gap-1 rounded-md bg-violet px-2 py-1 text-[11.5px] font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-40"><Check size={12} />Save</button>
                  </div>
                ) : draft.trim() && (
                  <div className="mt-1.5 flex items-center justify-end gap-1.5">
                    <button
                      onClick={reply}
                      title="Save reply (Enter)"
                      className="nodrag flex items-center gap-1 rounded-md bg-violet px-2 py-1 text-[11.5px] font-semibold text-white hover:bg-[#6d28d9]"
                    >
                      <CornerDownLeft size={12} />Reply
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function Avatar({ size, claude = false }: { size: number; claude?: boolean }) {
  return (
    <div
      className={`grid shrink-0 place-items-center rounded-full ${claude ? 'bg-violet text-white' : 'bg-card-hi text-ink/80'}`}
      style={{ width: size, height: size }}
      title={claude ? 'Claude' : 'You'}
    >
      {claude ? <Sparkles size={Math.round(size / 2)} /> : <User size={Math.round(size / 2)} />}
    </div>
  )
}

/** Comment pin: bubble with a bottom-left corner containing an avatar. */
function Pin({ count, resolved, active }: { count: number; resolved: boolean; active: boolean }) {
  return (
    <div
      title={`Comment${count > 1 ? ` · ${count} messages` : ''}${resolved ? ' · resolved' : ''} — hover to read`}
      className={`relative grid h-9 w-9 cursor-pointer place-items-center rounded-full rounded-bl-[4px] border-2 shadow-lg shadow-black/50 transition ${active ? 'scale-110' : ''}`}
      style={{
        background: '#1c2130',
        borderColor: active ? '#a78bfa' : '#4a5164',
        opacity: resolved && !active ? 0.55 : 1,
      }}
    >
      <User size={16} className="text-ink/85" />
      {resolved ? (
        <span className="absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full border border-[#0b0f19] bg-ok text-[#0b0f19]"><Check size={10} strokeWidth={3} /></span>
      ) : count > 1 ? (
        <span className="absolute -right-2 -top-1.5 min-w-4 rounded-full border border-[#0b0f19] bg-violet px-1 text-center font-mono text-[9.5px] font-bold leading-[14px] text-white">{count}</span>
      ) : null}
    </div>
  )
}

export const CommentNode = memo(CommentNodeImpl)
