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
  { op: 'left', title: 'Align left (Alt+A)', icon: <AlignStartVertical size={15} /> },
  { op: 'hcenter', title: 'Align horizontal centers (Alt+H)', icon: <AlignCenterVertical size={15} /> },
  { op: 'right', title: 'Align right (Alt+D)', icon: <AlignEndVertical size={15} /> },
  { op: 'top', title: 'Align top (Alt+W)', icon: <AlignStartHorizontal size={15} /> },
  { op: 'vcenter', title: 'Align vertical centers (Alt+V)', icon: <AlignCenterHorizontal size={15} /> },
  { op: 'bottom', title: 'Align bottom (Alt+S)', icon: <AlignEndHorizontal size={15} /> },
]
const DISTRIBUTE: { op: ArrangeOp; title: string; icon: React.ReactNode }[] = [
  { op: 'distribute-h', title: 'Distribute horizontally (Alt+Shift+H) — min. 3 nodes', icon: <AlignHorizontalDistributeCenter size={15} /> },
  { op: 'distribute-v', title: 'Distribute vertically (Alt+Shift+V) — min. 3 nodes', icon: <AlignVerticalDistributeCenter size={15} /> },
]

/** Toolbar when ≥ 2 nodes are selected: align, distribute, group/ungroup, duplicate, delete. */
export function SelectionToolbar() {
  // a string so it only re-renders when the selection changes, not on every node move
  const key = useDocStore((s) => s.nodes.filter((n) => n.selected).map((n) => n.id).join(','))
  const count = useDocStore((s) => arrangeTargets(s.nodes, s.nodes.filter((n) => n.selected).map((n) => n.id)).length)
  const frames = useDocStore((s) => s.nodes.filter((n) => n.selected && isFrame(n)).map((n) => n.id).join(','))
  const ids = key ? key.split(',') : []
  if (ids.length < 2) return null
  const st = useDocStore.getState

  return (
    <NodeToolbar nodeId={ids} isVisible position={Position.Top} offset={14}>
      <div className="nodrag nopan flex items-center gap-0.5 rounded-xl border border-line bg-card/95 px-1.5 py-1 shadow-2xl shadow-black/50 backdrop-blur">
        <span className="px-1.5 font-mono text-[10.5px] text-dim">{ids.length} selected</span>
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
        <Btn title="Wrap in a frame (Ctrl+G)" onClick={() => st().groupSelected()}><span className="flex items-center gap-1 px-0.5 text-xs"><Group size={15} />Group</span></Btn>
        {frames && <Btn title="Ungroup (Ctrl+Shift+G) — contents are kept" onClick={() => st().ungroupFrames(frames.split(','))}><Ungroup size={15} /></Btn>}
        <Sep />
        <Btn title="Copy links to all selected elements — paste them in a comment" onClick={() => copyElementLinks(ids)}><Link2 size={15} /></Btn>
        <Btn title="Duplicate (Ctrl+D)" onClick={() => { st().copySelected(); st().paste() }}><Copy size={15} /></Btn>
        <Btn title="Delete (Delete)" danger onClick={() => st().deleteSelected()}><Trash2 size={15} /></Btn>
      </div>
    </NodeToolbar>
  )
}

const Sep = () => <div className="mx-1 h-5 w-px bg-line" />
function Btn({ danger, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return <button {...p} className={`grid h-7 min-w-7 place-items-center rounded-md px-1 transition disabled:opacity-30 ${danger ? 'text-bad hover:bg-card-hi' : 'text-ink/80 hover:bg-card-hi hover:text-ink'}`} />
}
