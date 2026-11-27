import { useState } from 'react'
import { createPortal } from 'react-dom'
import { NodeToolbar, Position } from '@xyflow/react'
import { ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, BatteryCharging, ClipboardCopy, Code2, Copy, Link2, ListOrdered, MessageSquarePlus, StickyNote, Trash2, UserPlus } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { COLORS } from '../types'
import {
  insertMessage, isNote, MESSAGE_KINDS, NOTE_PLACEMENTS, setActivationMode, type Message, type NotePlacement, moveMessage, moveParticipant, parseSequence, participantId, PARTICIPANT_KINDS, removeMessage, removeParticipant, rid,
  serializeSequence, SEQUENCE_SYNTAX_HINT, type MessageKind, type ParticipantKind, type SequenceData,
} from '../../shared/sequence'
import { Btn } from './EdgeStyleControls'
import { toast } from './Toast'
import { copyElementLinks } from './Mention'

export type SeqActive = null | { t: 'msg'; i: number } | { t: 'part'; id: string }

type Props = { id: string; data: SequenceData; selected: boolean; active: SeqActive; setActive: (a: SeqActive) => void }

const KIND_LABEL: Record<ParticipantKind, string> = { participant: 'Participant', actor: 'Actor', database: 'Database', queue: 'Queue' }
const MSG_LABEL: Record<MessageKind, string> = { sync: 'Sync →', async: 'Async ⇀', reply: 'Reply ⇠' }
const NOTE_LABEL: Record<NotePlacement, string> = { over: 'Di atas', left: 'Kiri dari', right: 'Kanan dari' }
const MSG_TITLE: Record<MessageKind, string> = { sync: 'Panggilan sinkron (->>)', async: 'Pesan asinkron (-))', reply: 'Balasan / return (-->>)' }

/** Toolbar kontekstual sequence diagram: aksi diagram + aksi pesan/participant yang sedang dipilih. */
export function SequenceToolbar({ id, data, selected, active, setActive }: Props) {
  const multi = useDocStore((s) => s.nodes.filter((n) => n.selected).length > 1)
  const [text, setText] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const apply = (next: SequenceData) => useDocStore.getState().updateSequence(id, next)

  const msg = active?.t === 'msg' ? data.messages[active.i] : undefined
  const part = active?.t === 'part' ? data.participants.find((p) => p.id === active.id) : undefined

  const addParticipant = (kind: ParticipantKind) => {
    const label = kind === 'participant' ? 'Service' : kind === 'actor' ? 'User' : KIND_LABEL[kind]
    const pid = participantId(data, label)
    apply({ ...data, participants: [...data.participants, { id: pid, label: pid === label ? label : pid, kind }] })
    setActive({ t: 'part', id: pid })
  }
  const addMessage = () => {
    if (!data.participants.length) return
    const at = active?.t === 'msg' ? active.i + 1 : data.messages.length
    const prev = (active?.t === 'msg' ? data.messages.slice(0, active.i + 1) : data.messages).findLast((m) => !isNote(m))
    const ps = data.participants
    const from = prev ? prev.to : ps[0].id
    const to = prev ? (prev.from !== prev.to ? prev.from : ps.find((p) => p.id !== from)?.id ?? from) : (ps[1] ?? ps[0]).id
    const kind: MessageKind = prev?.kind === 'sync' ? 'reply' : 'sync'
    apply(insertMessage(data, at, { id: rid('m'), from, to, label: kind === 'reply' ? 'respons' : 'pesan', kind }))
    setActive({ t: 'msg', i: at })
  }
  const addNote = () => {
    if (!data.participants.length) return
    const at = active?.t === 'msg' ? active.i + 1 : data.messages.length
    const sel = active?.t === 'msg' ? data.messages[active.i] : undefined
    const p = active?.t === 'part' ? active.id : sel ? sel.to : data.participants[0].id
    const q = sel && !isNote(sel) && sel.from !== sel.to ? sel.from : p
    apply(insertMessage(data, at, { id: rid('n'), from: p, to: q, label: 'catatan', kind: 'note', placement: 'over' }))
    setActive({ t: 'msg', i: at })
  }
  /** toggle participant di daftar activate/deactivate pesan terpilih (mode manual) */
  const toggleAct = (m: Message, key: 'activate' | 'deactivate', pid: string) => {
    const list = m[key] ?? []
    setMsg({ [key]: list.includes(pid) ? list.filter((x) => x !== pid) : [...list, pid] })
  }
  const manual = data.activation === 'manual'
  const setMsg = (patch: Partial<Message>) => {
    if (active?.t !== 'msg') return
    apply({ ...data, messages: data.messages.map((m, k) => (k === active.i ? { ...m, ...patch } : m)) })
  }

  const openText = () => { setErr(null); setText(serializeSequence(data)) }
  const applyText = () => {
    if (text === null) return
    const r = parseSequence(text, { color: data.color })
    if (!r.ok) { setErr(`Baris ${r.line}: ${r.error}`); return }
    apply(r.data)
    setActive(null)
    setText(null)
  }

  const sel = 'rounded-md bg-card-hi px-1.5 py-0.5 text-xs text-ink outline-none'

  return (
    <NodeToolbar isVisible={selected && !multi} position={Position.Top} offset={12}>
      <div
        className="nodrag nopan flex flex-col items-center gap-1.5"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {text !== null && createPortal(
          <div className="fixed left-1/2 top-20 z-50 w-[520px] -translate-x-1/2 rounded-xl border border-line bg-card/95 p-2.5 shadow-2xl shadow-black/50 backdrop-blur">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold">Edit sebagai teks (Mermaid)</span>
              <span className="font-mono text-[10px] text-dim">Ctrl+Enter untuk terapkan</span>
            </div>
            <textarea
              autoFocus
              value={text}
              spellCheck={false}
              onChange={(e) => { setText(e.target.value); setErr(null) }}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); applyText() }
                if (e.key === 'Escape') setText(null)
              }}
              className="nowheel h-64 w-full resize-y rounded-lg border border-line bg-bg p-2 font-mono text-[11.5px] leading-relaxed text-ink outline-none focus:border-violet"
            />
            {err && <p className="mt-1 font-mono text-[11px] text-bad">{err}</p>}
            <details className="mt-1 text-[11px] text-muted">
              <summary className="cursor-pointer select-none">Sintaks</summary>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[10.5px] scroll-thin">{SEQUENCE_SYNTAX_HINT}</pre>
            </details>
            <div className="mt-2 flex justify-end gap-2">
              <button onClick={() => setText(null)} className="rounded-lg px-3 py-1 text-xs text-muted hover:bg-card-hi hover:text-ink">Batal</button>
              <button onClick={applyText} className="grad rounded-lg px-3 py-1 text-xs font-semibold text-white">Terapkan</button>
            </div>
          </div>,
          document.body,
        )}

        {/* kontrol item terpilih: bar tetap di bawah layar supaya tidak terdorong keluar viewport saat node tinggi */}
        {(msg || part) && createPortal(
          <div
            className="nodrag nopan fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-card/95 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {msg && active?.t === 'msg' && isNote(msg) && (
              <>
                <span className="mr-1 font-mono text-[10.5px] text-dim">Note</span>
                <select value={msg.placement ?? 'over'} onChange={(e) => { const pl = e.target.value as NotePlacement; setMsg(pl === 'over' ? { placement: pl } : { placement: pl, to: msg.from }) }} className={sel} title="Posisi">
                  {NOTE_PLACEMENTS.map((k) => <option key={k} value={k}>{NOTE_LABEL[k]}</option>)}
                </select>
                <select value={msg.from} onChange={(e) => setMsg(msg.placement === 'over' && msg.to !== msg.from ? { from: e.target.value } : { from: e.target.value, to: e.target.value })} className={sel} title="Participant">
                  {data.participants.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                {(msg.placement ?? 'over') === 'over' && (
                  <select value={msg.to} onChange={(e) => setMsg({ to: e.target.value })} className={sel} title="Membentang sampai">
                    {data.participants.map((p) => <option key={p.id} value={p.id}>{p.id === msg.from ? '— (satu)' : `… ${p.label}`}</option>)}
                  </select>
                )}
                <Sep />
                <Btn title="Naik" onClick={() => { if (active.i > 0) { apply(moveMessage(data, active.i, -1)); setActive({ t: 'msg', i: active.i - 1 }) } }}><ArrowUp size={14} /></Btn>
                <Btn title="Turun" onClick={() => { if (active.i < data.messages.length - 1) { apply(moveMessage(data, active.i, 1)); setActive({ t: 'msg', i: active.i + 1 }) } }}><ArrowDown size={14} /></Btn>
                <Btn title="Hapus note" danger onClick={() => { apply(removeMessage(data, active.i)); setActive(null) }}><Trash2 size={14} /></Btn>
              </>
            )}
            {msg && active?.t === 'msg' && !isNote(msg) && (
              <>
                <span className="mr-1 font-mono text-[10.5px] text-dim">Pesan</span>
                <select value={msg.from} onChange={(e) => setMsg({ from: e.target.value })} className={sel} title="Dari">
                  {data.participants.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <div className="flex rounded-lg bg-bg/60 p-0.5">
                  {MESSAGE_KINDS.map((k) => (
                    <Btn key={k} title={MSG_TITLE[k]} active={msg.kind === k} onClick={() => setMsg({ kind: k })}>
                      <span className="px-0.5 font-mono text-[10.5px]">{MSG_LABEL[k]}</span>
                    </Btn>
                  ))}
                </div>
                <select value={msg.to} onChange={(e) => setMsg({ to: e.target.value })} className={sel} title="Ke">
                  {data.participants.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <Btn title="Balik arah" onClick={() => setMsg({ from: msg.to, to: msg.from })}><ArrowLeftRight size={14} /></Btn>
                {manual && (
                  <>
                    <Sep />
                    <Btn title={`Aktifkan ${msg.to} mulai pesan ini (+)`} active={msg.activate?.includes(msg.to)} onClick={() => toggleAct(msg, 'activate', msg.to)}>
                      <span className="px-0.5 font-mono text-[10.5px]">+akt</span>
                    </Btn>
                    <Btn title={`Akhiri aktivasi ${msg.from} di pesan ini (-)`} active={msg.deactivate?.includes(msg.from)} onClick={() => toggleAct(msg, 'deactivate', msg.from)}>
                      <span className="px-0.5 font-mono text-[10.5px]">−akt</span>
                    </Btn>
                  </>
                )}
                <Sep />
                <Btn title="Naik" onClick={() => { if (active.i > 0) { apply(moveMessage(data, active.i, -1)); setActive({ t: 'msg', i: active.i - 1 }) } }}><ArrowUp size={14} /></Btn>
                <Btn title="Turun" onClick={() => { if (active.i < data.messages.length - 1) { apply(moveMessage(data, active.i, 1)); setActive({ t: 'msg', i: active.i + 1 }) } }}><ArrowDown size={14} /></Btn>
                <Btn title="Hapus pesan" danger onClick={() => { apply(removeMessage(data, active.i)); setActive(null) }}><Trash2 size={14} /></Btn>
              </>
            )}
            {part && (
              <>
                <span className="mr-1 max-w-28 truncate font-mono text-[10.5px] text-dim">{part.label}</span>
                <select
                  value={part.kind}
                  onChange={(e) => apply({ ...data, participants: data.participants.map((p) => (p.id === part.id ? { ...p, kind: e.target.value as ParticipantKind } : p)) })}
                  className={sel}
                >
                  {PARTICIPANT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                </select>
                <Btn title="Geser ke kiri" onClick={() => apply(moveParticipant(data, part.id, -1))}><ArrowLeft size={14} /></Btn>
                <Btn title="Geser ke kanan" onClick={() => apply(moveParticipant(data, part.id, 1))}><ArrowRight size={14} /></Btn>
                <Btn
                  title="Hapus participant (beserta pesannya)"
                  danger
                  onClick={() => { if (data.participants.length > 1) { apply(removeParticipant(data, part.id)); setActive(null) } else toast('Minimal satu participant', 'error') }}
                ><Trash2 size={14} /></Btn>
              </>
            )}
          </div>,
          document.body,
        )}

        <div className="flex items-center gap-1 rounded-xl border border-line bg-card/95 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur">
          {COLORS.map((c) => (
            <button
              key={c}
              title={c}
              onClick={() => apply({ ...data, color: c })}
              className={`h-5 w-5 rounded-full border-2 transition hover:scale-110 ${c === data.color ? 'border-white' : 'border-transparent'}`}
              style={{ background: c }}
            />
          ))}
          <Sep />
          <label className="flex items-center gap-1 rounded-md px-1 text-ink/80 hover:bg-card-hi" title="Tambah participant">
            <UserPlus size={14} />
            <select value="" onChange={(e) => e.target.value && addParticipant(e.target.value as ParticipantKind)} className="cursor-pointer bg-transparent text-xs outline-none">
              <option value="" disabled>Participant</option>
              {PARTICIPANT_KINDS.map((k) => <option key={k} value={k} className="bg-card">{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <Btn title={active?.t === 'msg' ? 'Tambah pesan setelah pesan terpilih' : 'Tambah pesan di akhir'} onClick={addMessage}>
            <span className="flex items-center gap-1 px-0.5 text-xs"><MessageSquarePlus size={14} />Pesan</span>
          </Btn>
          <Btn title={active?.t === 'msg' ? 'Tambah note setelah langkah terpilih' : 'Tambah note di akhir'} onClick={addNote}>
            <span className="flex items-center gap-1 px-0.5 text-xs"><StickyNote size={14} />Note</span>
          </Btn>
          <Btn
            title={manual ? 'Activation manual (+/− per pesan). Klik untuk kembali otomatis' : 'Activation otomatis (sync mengaktifkan, reply mengakhiri). Klik untuk manual'}
            active={manual}
            onClick={() => apply(setActivationMode(data, manual ? 'auto' : 'manual'))}
          ><BatteryCharging size={14} /></Btn>
          <Btn title="Penomoran otomatis" active={data.autonumber} onClick={() => apply({ ...data, autonumber: !data.autonumber })}><ListOrdered size={14} /></Btn>
          <Sep />
          <Btn title="Edit sebagai teks (Mermaid)" active={text !== null} onClick={() => (text === null ? openText() : setText(null))}><Code2 size={14} /></Btn>
          <Btn
            title="Salin sebagai Mermaid"
            onClick={() => navigator.clipboard.writeText(serializeSequence(data)).then(() => toast('Mermaid disalin ke clipboard'), () => toast('Gagal menyalin', 'error'))}
          ><ClipboardCopy size={14} /></Btn>
          <Sep />
          <Btn title="Salin link elemen — tempel di komentar untuk merujuk diagram ini" onClick={() => copyElementLinks([id])}><Link2 size={14} /></Btn>
          <Btn title="Duplikat" onClick={() => useDocStore.getState().duplicateNode(id)}><Copy size={14} /></Btn>
          <Btn title="Hapus" danger onClick={() => useDocStore.getState().deleteSelected()}><Trash2 size={14} /></Btn>
        </div>
      </div>
    </NodeToolbar>
  )
}

const Sep = () => <div className="mx-0.5 h-5 w-px bg-line" />
