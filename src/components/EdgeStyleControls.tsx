import { CornerDownRight, MoveRight, Spline, Trash2, Zap, ArrowLeftRight, Minus } from 'lucide-react'
import { COLORS, type EdgeStyle, type LineKind, type ArrowHead } from '../types'

type Props = { style: EdgeStyle; onChange: (patch: Partial<EdgeStyle>) => void; onDelete: () => void; children?: React.ReactNode }

const LINES: { v: LineKind; title: string; icon: React.ReactNode }[] = [
  { v: 'step', title: 'Elbow', icon: <CornerDownRight size={14} /> },
  { v: 'straight', title: 'Straight', icon: <MoveRight size={14} /> },
  { v: 'curve', title: 'Curved', icon: <Spline size={14} /> },
]
const HEADS: { v: ArrowHead; title: string; icon: React.ReactNode }[] = [
  { v: 'end', title: 'Arrow at end', icon: <MoveRight size={14} /> },
  { v: 'both', title: 'Two-way', icon: <ArrowLeftRight size={14} /> },
  { v: 'none', title: 'No arrowhead', icon: <Minus size={14} /> },
]
const EDGE_COLORS = ['#8b93a7', ...COLORS.filter((c) => c !== '#64748b')]

/** Line/arrow style controls — used by the edge toolbar and the free arrow toolbar. */
export function EdgeStyleControls({ style, onChange, onDelete, children }: Props) {
  return (
    <div
      className="nodrag nopan flex items-center gap-1 rounded-xl border border-line bg-card/95 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Seg>{LINES.map((l) => <Btn key={l.v} title={l.title} active={style.line === l.v} onClick={() => onChange({ line: l.v })}>{l.icon}</Btn>)}</Seg>
      <Sep />
      <Seg>
        <Btn title="Solid line" active={!style.dashed} onClick={() => onChange({ dashed: false })}><span className="block h-0.5 w-4 rounded bg-current" /></Btn>
        <Btn title="Dashed" active={style.dashed} onClick={() => onChange({ dashed: true })}><span className="block w-4 border-t-2 border-dashed border-current" /></Btn>
      </Seg>
      <Sep />
      <Seg>{HEADS.map((h) => <Btn key={h.v} title={h.title} active={style.arrow === h.v} onClick={() => onChange({ arrow: h.v })}>{h.icon}</Btn>)}</Seg>
      <Sep />
      {EDGE_COLORS.map((c) => (
        <button
          key={c}
          title={c}
          onClick={() => onChange({ color: c })}
          className={`h-4 w-4 rounded-full border-2 transition hover:scale-110 ${c === style.color ? 'border-white' : 'border-transparent'}`}
          style={{ background: c }}
        />
      ))}
      <Sep />
      <Btn title="Flow animation" active={style.animated} onClick={() => onChange({ animated: !style.animated })}><Zap size={14} /></Btn>
      {children}
      <Btn title="Delete" onClick={onDelete} danger><Trash2 size={14} /></Btn>
    </div>
  )
}

const Seg = ({ children }: { children: React.ReactNode }) => <div className="flex rounded-lg bg-bg/60 p-0.5">{children}</div>
const Sep = () => <div className="mx-0.5 h-5 w-px bg-line" />
export function Btn({ active, danger, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; danger?: boolean }) {
  return (
    <button
      {...p}
      className={`grid h-6 min-w-6 place-items-center rounded-md px-1 transition ${active ? 'bg-violet/30 text-violet-soft' : danger ? 'text-bad hover:bg-card-hi' : 'text-ink/75 hover:bg-card-hi hover:text-ink'}`}
    />
  )
}
