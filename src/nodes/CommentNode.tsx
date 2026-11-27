import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useInternalNode, useReactFlow, type NodeProps } from '@xyflow/react'
import { Check, CornerDownLeft, MapPin, MessageSquare, Pencil, RotateCcw, Trash2, User, X } from 'lucide-react'
import type { CommentMsg, CommentNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'
import { addReply, editMessage, pointerLine, removeMessage, timeLabel } from '../lib/comments'
import { nodeLabel } from '../lib/presentation'
import { useWheelScroll } from './useWheelScroll'
import { useElementRefs } from '../components/useElementRefs'
import { MentionChip } from '../components/Mention'
import { decodeMentions, parseMentions, type Mention } from '../lib/mentions'
import { toast } from '../components/Toast'

/** jeda sebelum kartu ditutup setelah kursor keluar (supaya bisa berpindah dari pin ke kartu) */
const CLOSE_DELAY = 180
/** tinggi maksimum kotak balasan (±6 baris); lebih dari itu isinya digulir */
const INPUT_MAX_H = 120

/**
 * Komentar di kanvas, seperti pin komentar di Figma:
 * - bawaan: pin (+ jumlah pesan, ✓ bila selesai) — node seukuran pin
 * - hover pin → kartu thread muncul di sampingnya; klik (terpilih) → kartu tetap terbuka
 * - garis putus-putus menunjuk ke node yang dikomentari
 */
function CommentNodeImpl({ id, data, selected }: NodeProps<CommentNodeT>) {
  const [draft, setDraft] = useState('')
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false) // kotak balasan sedang dipakai → kartu jangan tertutup
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // tempel link elemen → @Label, disimpan sebagai @[Label](id)
  const refs = useElementRefs({ value: draft, setValue: setDraft, inputRef })
  // scroll di atas komentar: gulir daftar pesan bila masih bisa, selain itu kanvas yang bergeser (bukan `nowheel`)
  const rootRef = useRef<HTMLDivElement>(null)
  useWheelScroll(rootRef)
  const { fitView } = useReactFlow()
  const self = useInternalNode(id)
  const target = useInternalNode(data.target ?? '')
  const targetNode = useDocStore((s) => (data.target ? s.nodes.find((n) => n.id === data.target) : undefined))
  const [, tick] = useState(0)

  const open = hover || selected || focused
  // waktu relatif ("5 mnt") diperbarui tiap menit
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60_000); return () => clearInterval(t) }, [])
  // kartu dibuka / pesan baru → gulir ke pesan terbaru
  useEffect(() => { if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight }) }, [open, data.thread.length])
  useEffect(() => () => clearTimeout(closeTimer.current), [])
  // kotak balasan membesar mengikuti isi sampai INPUT_MAX_H, lalu bisa digulir
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, INPUT_MAX_H)}px` // +2 = border atas & bawah
    el.style.overflowY = el.scrollHeight + 2 > INPUT_MAX_H ? 'auto' : 'hidden'
  }, [draft, open])

  const enter = () => { clearTimeout(closeTimer.current); setHover(true) }
  const leave = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setHover(false), CLOSE_DELAY) }

  const save = (next: typeof data) => {
    const st = useDocStore.getState()
    st.snapshot()
    st.updateNodeData(id, next)
  }
  // edit memakai kotak input yang sama dengan balasan; draf balasan disimpan dulu lalu dikembalikan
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
  /** hapus pesan sendiri; pesan terakhir → komentarnya ikut dihapus (semua bisa di-undo) */
  const deleteMsg = (msgId: string) => {
    if (editingMsg === msgId) endEdit()
    const next = removeMessage(data, msgId)
    if (next) { save(next); toast('Pesan dihapus — Ctrl+Z untuk membatalkan', 'info'); return }
    const st = useDocStore.getState()
    st.snapshot()
    st.setGraph(st.nodes.filter((n) => n.id !== id), st.edges)
    toast('Komentar dihapus — Ctrl+Z untuk membatalkan', 'info')
  }
  const reply = () => {
    // @Label yang masih utuh → @[Label](id)
    const text = refs.encode(draft).trim()
    if (!text) return
    save(addReply(data, text))
    setDraft('')
    refs.reset()
  }
  const resolved = data.resolved

  // garis penunjuk ke target (koordinat relatif pin)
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
          ? <IconBtn title="Buka kembali" onClick={() => save({ ...data, resolved: false })}><span className="flex items-center gap-1 text-xs"><RotateCcw size={13} />Buka lagi</span></IconBtn>
          : <IconBtn title="Tandai selesai" onClick={() => save({ ...data, resolved: true })} className="text-ok"><span className="flex items-center gap-1 text-xs"><Check size={13} />Selesai</span></IconBtn>}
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
          // kartu mengambang di kanan pin; padding kiri = jembatan hover dari pin ke kartu
          <div className="absolute left-full top-0 w-[300px] pl-2" onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false) }}>
            <div
              className="w-full overflow-hidden rounded-xl border bg-[#141823] shadow-2xl shadow-black/60"
              style={{ borderColor: selected ? '#a78bfa' : resolved ? '#2a3142' : '#7c3aed88' }}
            >
              <div className="flex items-center gap-2 border-b border-line bg-violet/10 px-3 py-2">
                <MessageSquare size={14} className="shrink-0 text-violet-soft" />
                <span className="text-[12.5px] font-semibold text-ink">Komentar</span>
                {resolved && <span className="rounded bg-ok/15 px-1.5 font-mono text-[10px] text-ok">selesai</span>}
                {data.target && (
                  <button
                    title={targetNode ? 'Tampilkan elemen yang dikomentari' : 'Elemen yang dikomentari sudah dihapus'}
                    disabled={!targetNode}
                    onClick={() => targetNode && fitView({ nodes: [{ id: targetNode.id }, { id }], padding: 0.3, duration: 400 })}
                    className="nodrag ml-auto flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted hover:bg-card-hi hover:text-ink disabled:cursor-default disabled:line-through disabled:opacity-60"
                  >
                    <MapPin size={11} className="shrink-0" />
                    <span className="truncate">{targetNode ? nodeLabel(targetNode).replace(/\s+/g, ' ') : 'dihapus'}</span>
                  </button>
                )}
              </div>

              <div ref={listRef} className="scroll-comment max-h-[280px] space-y-3 overflow-y-auto py-2.5 pl-3 pr-1.5">
                {data.thread.length === 0 && <div className="text-[12px] text-dim">Belum ada pesan. Tulis komentar di bawah.</div>}
                {data.thread.map((m) => (
                  <div key={m.id} className={`group/msg -mx-1.5 flex gap-2 rounded-lg px-1.5 transition-colors ${editingMsg === m.id ? 'bg-violet/15 ring-1 ring-violet/40' : ''}`}>
                    <Avatar size={24} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[12px] font-semibold text-ink">Kamu</span>
                        <span className="font-mono text-[10px] text-dim">{timeLabel(m.at)}</span>
                        {m.editedAt && <span className="font-mono text-[10px] text-dim" title={`Diedit ${timeLabel(m.editedAt)}`}>(diedit)</span>}
                        {editingMsg !== m.id && (
                          <span className="ml-auto flex gap-0.5 opacity-0 transition group-hover/msg:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                            <button title="Edit pesan" aria-label="Edit pesan" onClick={() => startEdit(m)} className="nodrag rounded p-1 text-dim hover:bg-card-hi hover:text-ink"><Pencil size={11} /></button>
                            <button title="Hapus pesan" aria-label="Hapus pesan" onClick={() => deleteMsg(m.id)} className="nodrag rounded p-1 text-dim hover:bg-bad/15 hover:text-bad"><Trash2 size={11} /></button>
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
                    <span className="whitespace-nowrap font-medium">Mengedit pesan</span>
                    <span className="min-w-0 truncate font-mono text-[10px] text-dim">Enter · Esc</span>
                    <button title="Batal mengedit (Esc)" aria-label="Batal mengedit" onClick={endEdit} className="nodrag ml-auto rounded p-0.5 text-dim hover:bg-card-hi hover:text-ink"><X size={12} /></button>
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
                  placeholder={data.thread.length ? 'Balas… (tempel link elemen untuk merujuknya)' : 'Tulis komentar…'}
                  className={`scroll-comment nodrag block w-full resize-none rounded-lg border bg-bg py-1.5 pl-2.5 pr-1 text-[12.5px] leading-[1.5] text-ink outline-none placeholder:text-dim focus:border-violet/70 ${editingMsg ? 'border-violet/60' : 'border-line'}`}
                />
                {editingMsg ? (
                  <div className="mt-1.5 flex items-center justify-end gap-1.5">
                    <button onClick={endEdit} className="nodrag rounded-md border border-line px-2 py-1 text-[11.5px] text-muted hover:bg-card-hi hover:text-ink">Batal</button>
                    <button onClick={saveEdit} disabled={!draft.trim()} title="Simpan perubahan (Enter)" className="nodrag flex items-center gap-1 rounded-md bg-violet px-2 py-1 text-[11.5px] font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-40"><Check size={12} />Simpan</button>
                  </div>
                ) : draft.trim() && (
                  <div className="mt-1.5 flex items-center justify-end gap-1.5">
                    <button
                      onClick={reply}
                      title="Simpan balasan (Enter)"
                      className="nodrag flex items-center gap-1 rounded-md bg-violet px-2 py-1 text-[11.5px] font-semibold text-white hover:bg-[#6d28d9]"
                    >
                      <CornerDownLeft size={12} />Balas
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

function Avatar({ size }: { size: number }) {
  return (
    <div className="grid shrink-0 place-items-center rounded-full bg-card-hi text-ink/80" style={{ width: size, height: size }}>
      <User size={Math.round(size / 2)} />
    </div>
  )
}

/** Pin komentar: gelembung bersudut kiri-bawah berisi avatar. */
function Pin({ count, resolved, active }: { count: number; resolved: boolean; active: boolean }) {
  return (
    <div
      title={`Komentar${count > 1 ? ` · ${count} pesan` : ''}${resolved ? ' · selesai' : ''} — arahkan kursor untuk membaca`}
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
