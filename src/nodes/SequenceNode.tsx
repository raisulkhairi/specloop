import { memo, useMemo, useState } from 'react'
import type { NodeProps } from '@xyflow/react'
import type { SequenceNodeT } from '../types'
import { isNote, layoutSequence, messageNumbers, SEQ, type Participant, type SequenceData } from '../../shared/sequence'
import { SHAPES } from '../../shared/shapeKinds'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { Handles } from './Handles'
import { SequenceToolbar, type SeqActive } from '../components/SequenceToolbar'
import { usePresentedMessage } from '../store/usePresentation'

const LINE = '#9aa3b8'
const FILL = '#171b26'

/** UML sequence diagram: participants + lifelines, ordered messages, activation bars, fragments (loop/alt/opt/par). */
function SequenceNodeImpl({ id, data, selected }: NodeProps<SequenceNodeT>) {
  const L = useMemo(() => layoutSequence(data), [data])
  const nums = useMemo(() => messageNumbers(data), [data])
  // presentation: messages after the active step are faded, the active step is highlighted
  const presMsg = usePresentedMessage(id)
  const fade = (i: number) => (presMsg !== null && i > presMsg ? 0.15 : 1)
  const boxes = data.boxes ?? []
  const [picked, setActive] = useState<SeqActive>(null)
  // the message/participant selection only applies while the node is selected; out-of-range indices are ignored
  const active = selected && picked && (picked.t === 'part' ? data.participants.some((p) => p.id === picked.id) : picked.i < data.messages.length) ? picked : null
  // EditableText already took a snapshot before commit → do not snapshot again
  const edit = (next: SequenceData) => useDocStore.getState().updateSequence(id, next, false)
  const { HEAD_H, ACT_W, PAD } = SEQ
  const solid = `sq-${id}-solid`, open = `sq-${id}-open`

  return (
    <>
      <SequenceToolbar id={id} data={data} selected={selected} active={active} setActive={setActive} />
      <Handles />
      <div
        className="relative rounded-2xl border border-line bg-[#0f131d]/90"
        style={{ width: L.width, height: L.height, filter: selected ? undefined : 'drop-shadow(0 6px 14px #0007)', boxShadow: selected ? `0 0 0 1.5px ${data.color}` : undefined }}
      >
        <svg width={L.width} height={L.height} className="absolute inset-0 overflow-visible" style={{ pointerEvents: 'none' }}>
          <defs>
            <marker id={solid} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" fill={LINE} />
            </marker>
            <marker id={open} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
              <path d="M0,0 L10,5 L0,10" fill="none" stroke={LINE} strokeWidth={1.6} />
            </marker>
          </defs>

          {/* participant grouping box */}
          {boxes.map((b, k) => {
            const r = L.boxes[k]
            const c = b.color && b.color !== 'transparent' ? b.color : '#8b93a7'
            return <rect key={b.id} x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} rx={10} fill={c} fillOpacity={b.color === 'transparent' ? 0 : 0.08} stroke={c} strokeOpacity={0.45} strokeDasharray="4 3" />
          })}

          {/* fragment */}
          {data.fragments.map((f, k) => {
            const r = L.frags[k]
            const tabW = f.kind.length * 7.5 + 18
            return (
              <g key={f.id}>
                <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} rx={6} fill={`${data.color}0f`} stroke="#5d6680" strokeWidth={1.2} />
                <path d={`M${r.x1} ${r.y1 + 6}Q${r.x1} ${r.y1} ${r.x1 + 6} ${r.y1}H${r.x1 + tabW}V${r.y1 + 12}L${r.x1 + tabW - 6} ${r.y1 + 19}H${r.x1}Z`} fill="#2a3142" stroke="#5d6680" strokeWidth={1.2} />
                <text x={r.x1 + 8} y={r.y1 + 13.5} fill="#dfe2f1" fontSize={11} fontWeight={700} fontFamily="ui-monospace, monospace">{f.kind}</text>
                {r.elses.map((ey, j) => <line key={j} x1={r.x1} x2={r.x2} y1={ey + 4} y2={ey + 4} stroke="#5d6680" strokeDasharray="6 4" />)}
              </g>
            )
          })}

          {/* lifeline */}
          {L.lifelines.map((l) => {
            const x = L.cols[l.col].x
            return (
              <g key={l.col}>
                <line x1={x} x2={x} y1={l.y1} y2={l.y2} stroke="#4a5164" strokeWidth={1.5} strokeDasharray="6 5" />
                {l.destroyed && <path d={`M${x - 9} ${l.y2 - 9}L${x + 9} ${l.y2 + 9}M${x + 9} ${l.y2 - 9}L${x - 9} ${l.y2 + 9}`} stroke="#ef4444" strokeWidth={2.4} strokeLinecap="round" />}
              </g>
            )
          })}

          {/* activation bar */}
          {L.activations.map((a, k) => (
            <rect key={k} x={L.cols[a.col].x - ACT_W / 2 + (a.depth * ACT_W) / 2} y={a.y1} width={ACT_W} height={Math.max(6, a.y2 - a.y1)} rx={2} fill="#262c3d" stroke={data.color} strokeWidth={1.3} />
          ))}

          {/* messages */}
          {data.messages.map((m, i) => {
            const r = L.rows[i]
            const on = (active?.t === 'msg' && active.i === i) || presMsg === i
            if (r.note) {
              const n = r.note, f = 9
              return (
                <path
                  key={m.id}
                  opacity={fade(i)}
                  d={`M${n.x1} ${n.y1}H${n.x2 - f}L${n.x2} ${n.y1 + f}V${n.y2}H${n.x1}Z M${n.x2 - f} ${n.y1}V${n.y1 + f}H${n.x2}`}
                  fill="#3a3320" stroke={on ? '#a78bfa' : '#b59a4a'} strokeWidth={on ? 2 : 1.2} strokeLinejoin="round"
                  style={{ pointerEvents: 'all', cursor: 'pointer' }}
                  onClick={() => setActive({ t: 'msg', i })}
                />
              )
            }
            const d = r.self ? `M${r.x1} ${r.y}H${r.x1 + 40}V${r.y + 22}H${r.x2}` : `M${r.x1} ${r.y}H${r.x2}`
            return (
              <g key={m.id} opacity={fade(i)} style={{ transition: 'opacity .3s' }}>
                <path
                  d={d} fill="none" stroke={on ? '#a78bfa' : LINE} strokeWidth={on ? 2.2 : 1.6} strokeLinejoin="round"
                  strokeDasharray={m.kind === 'reply' ? '6 4' : undefined}
                  markerEnd={`url(#${m.kind === 'sync' ? solid : open})`}
                />
                <path
                  d={d} fill="none" stroke="transparent" strokeWidth={14} style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  onClick={() => setActive({ t: 'msg', i })}
                />
              </g>
            )
          })}

          {/* top & bottom participant headers */}
          {L.heads.map(({ col, y }) => {
            const p = data.participants[col], c = L.cols[col]
            return <Head key={p.id} p={p} x={c.x - c.w / 2} y={y} w={c.w} color={data.color} on={active?.t === 'part' && active.id === p.id} />
          })}
          {L.bottomHeads.map(({ col, y }) => {
            const p = data.participants[col], c = L.cols[col]
            return <Head key={`${p.id}-b`} p={p} x={c.x - c.w / 2} y={y} w={c.w} color={data.color} on={false} />
          })}
        </svg>

        {/* HTML labels (editable with double-click) */}
        {data.title ? (
          <div className="absolute" style={{ left: PAD, top: PAD - 4, right: PAD }}>
            <EditableText value={data.title} placeholder="Diagram title" onCommit={(v) => edit({ ...data, title: v.trim() })} className="text-left text-[15px] font-semibold text-ink" />
          </div>
        ) : null}

        {data.participants.map((p, i) => {
          const c = L.cols[i]
          const box = (y: number, editable: boolean) => (
            <div
              key={`${p.id}-${y}`}
              className="absolute flex justify-center"
              style={{ left: c.x - c.w / 2 + 6, width: c.w - 12, top: y + (p.kind === 'actor' ? HEAD_H - 17 : p.kind === 'database' ? 16 : 0), height: p.kind === 'actor' ? 17 : HEAD_H - (p.kind === 'database' ? 16 : 0), alignItems: 'center' }}
              onClick={() => setActive({ t: 'part', id: p.id })}
            >
              {editable ? (
                <EditableText
                  value={p.label}
                  onCommit={(v) => v.trim() && edit({ ...data, participants: data.participants.map((x) => (x.id === p.id ? { ...x, label: v.trim() } : x)) })}
                  className="w-full truncate text-center text-[12.5px] font-semibold leading-tight text-ink"
                />
              ) : (
                <div className="w-full truncate text-center text-[12.5px] font-semibold leading-tight text-ink/70">{p.label}</div>
              )}
            </div>
          )
          const bottom = L.bottomHeads.find((h) => h.col === i)
          return [box(L.heads[i].y, true), bottom ? box(bottom.y, false) : null]
        })}

        {boxes.map((b, k) => (
          <div key={b.id} className="absolute font-mono text-[11px] font-semibold text-ink/70" style={{ left: L.boxes[k].x1 + 8, top: L.boxes[k].y1 + 4, width: L.boxes[k].x2 - L.boxes[k].x1 - 16 }}>
            <EditableText value={b.label} placeholder="group" onCommit={(v) => edit({ ...data, boxes: boxes.map((x) => (x.id === b.id ? { ...x, label: v.trim() } : x)) })} className="truncate text-left" />
          </div>
        ))}

        {data.messages.map((m, i) => {
          const r = L.rows[i]
          const setLabel = (v: string) => edit({ ...data, messages: data.messages.map((x, k) => (k === i ? { ...x, label: v.trim() } : x)) })
          if (isNote(m) && r.note) {
            return (
              <div
                key={m.id}
                className="absolute flex items-center justify-center px-2.5 text-[11.5px] leading-[15px] text-[#f5e7b8] transition-opacity"
                style={{ opacity: fade(i), left: r.note.x1, top: r.note.y1, width: r.note.x2 - r.note.x1, height: r.note.y2 - r.note.y1 }}
                onClick={() => setActive({ t: 'msg', i })}
              >
                <EditableText value={m.label} placeholder="note" onCommit={setLabel} className="w-full text-center" />
              </div>
            )
          }
          const left = r.self ? r.x1 + 6 : Math.min(r.x1, r.x2)
          const width = r.self ? undefined : Math.abs(r.x2 - r.x1)
          return (
            <div
              key={m.id}
              className="absolute flex"
              style={{ opacity: fade(i), transition: 'opacity .3s', left, width, top: r.y - 22, height: 20, justifyContent: r.self ? 'flex-start' : 'center', alignItems: 'flex-end' }}
              onClick={() => setActive({ t: 'msg', i })}
            >
              <div className={`flex items-center gap-1 whitespace-nowrap rounded px-1 font-mono text-[11px] ${(active?.t === 'msg' && active.i === i) || presMsg === i ? 'bg-violet/25 text-violet-soft' : 'text-ink/90'}`}>
                {data.autonumber && (
                  <span className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9.5px] font-bold text-white" style={{ background: data.color }}>{nums[i]}</span>
                )}
                <EditableText
                  value={m.label}
                  placeholder="message"
                  onCommit={setLabel}
                  className="min-w-6 whitespace-nowrap"
                />
              </div>
            </div>
          )
        })}

        {data.fragments.map((f, k) => {
          const r = L.frags[k]
          const tabW = f.kind.length * 7.5 + 18
          const label = (v: string, onCommit: (v: string) => void, x: number, y: number, key: string) => (
            <div key={key} className="absolute font-mono text-[11px] text-ink/75" style={{ left: x, top: y }}>
              <EditableText value={v ? `[${v}]` : ''} placeholder="[condition]" onCommit={(t) => onCommit(t.trim().replace(/^\[|\]$/g, '').trim())} className="whitespace-nowrap text-left" />
            </div>
          )
          const setF = (patch: Partial<typeof f>) => edit({ ...data, fragments: data.fragments.map((x) => (x.id === f.id ? { ...x, ...patch } : x)) })
          return [
            label(f.label, (v) => setF({ label: v }), r.x1 + tabW + 6, r.y1 + 2, `${f.id}-l`),
            ...f.elses.map((e, j) =>
              label(e.label, (v) => setF({ elses: f.elses.map((x, q) => (q === j ? { ...x, label: v } : x)) }), r.x1 + 8, r.elses[j] + 7, `${f.id}-e${j}`),
            ),
          ]
        })}
      </div>
    </>
  )
}
export const SequenceNode = memo(SequenceNodeImpl)

/** Participant header shape in diagram coordinates. */
function Head({ p, x, y, w, color, on }: { p: Participant; x: number; y: number; w: number; color: string; on: boolean }) {
  const h = SEQ.HEAD_H
  const stroke = on ? '#a78bfa' : color
  const sw = on ? 2.4 : 1.6
  if (p.kind === 'actor') {
    const cx = x + w / 2, t = y + 3
    return (
      <g fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round">
        <circle cx={cx} cy={t + 7} r={6.5} fill={FILL} />
        <path d={`M${cx} ${t + 13.5}V${t + 26}M${cx - 10} ${t + 18}H${cx + 10}M${cx} ${t + 26}L${cx - 8} ${t + 36}M${cx} ${t + 26}L${cx + 8} ${t + 36}`} />
      </g>
    )
  }
  if (p.kind === 'database')
    return (
      <g transform={`translate(${x} ${y})`}>
        {SHAPES.database.paths(w, h).map((s, i) => <path key={i} d={s.d} fill={s.fill ? FILL : 'none'} stroke={stroke} strokeWidth={sw} />)}
      </g>
    )
  if (p.kind === 'queue') {
    const r = 9
    return (
      <g fill={FILL} stroke={stroke} strokeWidth={sw}>
        <path d={`M${x + r} ${y + 1}H${x + w - r}A${r} ${h / 2 - 1} 0 0 1 ${x + w - r} ${y + h - 1}H${x + r}A${r} ${h / 2 - 1} 0 0 1 ${x + r} ${y + 1}Z`} />
        <path d={`M${x + w - r} ${y + 1}A${r} ${h / 2 - 1} 0 0 0 ${x + w - r} ${y + h - 1}`} fill="none" />
      </g>
    )
  }
  return <rect x={x + 0.8} y={y + 0.8} width={w - 1.6} height={h - 1.6} rx={9} fill={FILL} stroke={stroke} strokeWidth={sw} />
}
