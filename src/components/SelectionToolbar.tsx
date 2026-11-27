import { NodeToolbar, Position } from '@xyflow/react'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter,
  AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, Copy, Group, Link2, Trash2, Ungroup,
} from 'lucide-react'
import { copyElementLinks } from './Mention'
import { useDocStore } from '../store/useDocStore'
import { arrangeTargets, minFor, type ArrangeOp } from '../lib/align'
import { isFrame } from '../lib/frames'

const ALIGN: { op: ArrangeOp; title: string; icon: React.ReactNode }[] = [
  { op: 'left', title: 'Rata kiri (Alt+A)', icon: <AlignStartVertical size={15} /> },
  { op: 'hcenter', title: 'Rata tengah horizontal (Alt+H)', icon: <AlignCenterVertical size={15} /> },
  { op: 'right', title: 'Rata kanan (Alt+D)', icon: <AlignEndVertical size={15} /> },
  { op: 'top', title: 'Rata atas (Alt+W)', icon: <AlignStartHorizontal size={15} /> },
  { op: 'vcenter', title: 'Rata tengah vertikal (Alt+V)', icon: <AlignCenterHorizontal size={15} /> },
  { op: 'bottom', title: 'Rata bawah (Alt+S)', icon: <AlignEndHorizontal size={15} /> },
]
const DISTRIBUTE: { op: ArrangeOp; title: string; icon: React.ReactNode }[] = [
  { op: 'distribute-h', title: 'Jarak horizontal sama (Alt+Shift+H) — min. 3 node', icon: <AlignHorizontalDistributeCenter size={15} /> },
  { op: 'distribute-v', title: 'Jarak vertikal sama (Alt+Shift+V) — min. 3 node', icon: <AlignVerticalDistributeCenter size={15} /> },
]

/** Toolbar saat ≥ 2 node dipilih: align, distribute, grup/lepas grup, duplikat, hapus. */
export function SelectionToolbar() {
  // string supaya hanya re-render bila seleksi berubah, bukan tiap node digeser
  const key = useDocStore((s) => s.nodes.filter((n) => n.selected).map((n) => n.id).join(','))
  const count = useDocStore((s) => arrangeTargets(s.nodes, s.nodes.filter((n) => n.selected).map((n) => n.id)).length)
  const frames = useDocStore((s) => s.nodes.filter((n) => n.selected && isFrame(n)).map((n) => n.id).join(','))
  const ids = key ? key.split(',') : []
  if (ids.length < 2) return null
  const st = useDocStore.getState

  return (
    <NodeToolbar nodeId={ids} isVisible position={Position.Top} offset={14}>
      <div className="nodrag nopan flex items-center gap-0.5 rounded-xl border border-line bg-card/95 px-1.5 py-1 shadow-2xl shadow-black/50 backdrop-blur">
        <span className="px-1.5 font-mono text-[10.5px] text-dim">{ids.length} dipilih</span>
        <Sep />
        {ALIGN.map((a, i) => (
          <span key={a.op} className="contents">
            {i === 3 && <Sep />}
            <Btn title={a.title} disabled={count < minFor(a.op)} onClick={() => st().arrangeSelected(a.op)}>{a.icon}</Btn>
          </span>
        ))}
        <Sep />
        {DISTRIBUTE.map((a) => <Btn key={a.op} title={a.title} disabled={count < minFor(a.op)} onClick={() => st().arrangeSelected(a.op)}>{a.icon}</Btn>)}
        <Sep />
        <Btn title="Bungkus dalam frame (Ctrl+G)" onClick={() => st().groupSelected()}><span className="flex items-center gap-1 px-0.5 text-xs"><Group size={15} />Grup</span></Btn>
        {frames && <Btn title="Lepas grup (Ctrl+Shift+G) — isi tetap ada" onClick={() => st().ungroupFrames(frames.split(','))}><Ungroup size={15} /></Btn>}
        <Sep />
        <Btn title="Salin link semua elemen terpilih — tempel di komentar" onClick={() => copyElementLinks(ids)}><Link2 size={15} /></Btn>
        <Btn title="Duplikat (Ctrl+D)" onClick={() => { st().copySelected(); st().paste() }}><Copy size={15} /></Btn>
        <Btn title="Hapus (Delete)" danger onClick={() => st().deleteSelected()}><Trash2 size={15} /></Btn>
      </div>
    </NodeToolbar>
  )
}

const Sep = () => <div className="mx-1 h-5 w-px bg-line" />
function Btn({ danger, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return <button {...p} className={`grid h-7 min-w-7 place-items-center rounded-md px-1 transition disabled:opacity-30 ${danger ? 'text-bad hover:bg-card-hi' : 'text-ink/80 hover:bg-card-hi hover:text-ink'}`} />
}
