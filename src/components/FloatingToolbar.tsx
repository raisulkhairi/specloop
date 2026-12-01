import { NodeToolbar, Position } from '@xyflow/react'
import { ArrowUpToLine, Blocks, Copy, Link2, Trash2 } from 'lucide-react'
import { copyElementLinks } from './Mention'
import { embedSnippet } from '../lib/embed'
import { toast } from './Toast'
import { useDocStore } from '../store/useDocStore'
import { COLORS, STICKY_COLORS, type ShapeKind } from '../types'
import { SHAPES, SHAPE_KINDS } from '../../shared/shapeKinds'

type Props = {
  id: string
  selected: boolean
  color?: string
  palette?: 'main' | 'sticky'
  shape?: ShapeKind
  fontSize?: number
  children?: React.ReactNode
  /** "Copy embed code" button (shown by default; comments cannot be embedded) */
  embed?: boolean
}


/** Context toolbar above the selected node — replaces a properties panel. */
export function FloatingToolbar({ id, selected, color, palette = 'main', shape, fontSize, children, embed = true }: Props) {
  const multi = useDocStore((s) => s.nodes.filter((n) => n.selected).length > 1)
  const set = (patch: Record<string, unknown>) => {
    const st = useDocStore.getState()
    st.snapshot()
    st.updateNodeData(id, patch)
  }
  const colors = palette === 'sticky' ? STICKY_COLORS : COLORS
  /** Change the shape; if the node size is still the old shape's default, use the new shape's default size. */
  const changeShape = (k: ShapeKind) => {
    const st = useDocStore.getState()
    st.snapshot()
    st.setGraph(
      st.nodes.map((n) => {
        if (n.id !== id || n.type !== 'shape') return n
        const old = SHAPES[n.data.shape]
        const isDefault = n.width === old.width && n.height === old.height
        return { ...n, ...(isDefault ? { width: SHAPES[k].width, height: SHAPES[k].height } : {}), data: { ...n.data, shape: k } }
      }),
      st.edges,
    )
  }

  return (
    <NodeToolbar isVisible={selected && !multi} position={Position.Top} offset={12}>
      <div className="nodrag flex items-center gap-1 rounded-xl border border-line bg-card/95 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur">
        {color !== undefined &&
          colors.map((c) => (
            <button
              key={c}
              title={c}
              onClick={() => set({ color: c })}
              className={`h-5 w-5 rounded-full border-2 transition hover:scale-110 ${c === color ? 'border-white' : 'border-transparent'}`}
              style={{ background: c }}
            />
          ))}
        {shape && (
          <>
            <Sep />
            <select
              value={shape}
              onChange={(e) => changeShape(e.target.value as ShapeKind)}
              className="rounded-md bg-card-hi px-1.5 py-0.5 text-xs text-ink outline-none"
            >
              {/* basic shapes only; this node's own advanced shape (old document/import) is still listed so the value stays valid */}
              {SHAPE_KINDS.filter((k) => SHAPES[k].group === 'basic' || k === shape).map((k) => <option key={k} value={k}>{SHAPES[k].label}</option>)}
            </select>
          </>
        )}
        {fontSize !== undefined && (
          <>
            <Sep />
            <button className="tb" onClick={() => set({ fontSize: Math.max(10, fontSize - 2) })}>A-</button>
            <span className="w-6 text-center font-mono text-[11px] text-muted">{fontSize}</span>
            <button className="tb" onClick={() => set({ fontSize: Math.min(96, fontSize + 2) })}>A+</button>
          </>
        )}
        {children}
        <Sep />
        <IconBtn title="Copy element link — paste it in a comment to reference this element" onClick={() => copyElementLinks([id])}><Link2 size={14} /></IconBtn>
        {embed && <IconBtn
          title="Copy embed code — paste it in a Doc (e.g. a PRD); the Doc view updates when this element is edited"
          onClick={() => {
            const doc = useDocStore.getState().currentId
            if (!doc) return
            navigator.clipboard.writeText(embedSnippet({ doc, node: id })).then(() => toast('Embed code copied — paste it in a Doc', 'success'), () => toast('Copy failed', 'error'))
          }}
        ><Blocks size={14} /></IconBtn>}
        <IconBtn title="Duplicate" onClick={() => useDocStore.getState().duplicateNode(id)}><Copy size={14} /></IconBtn>
        <IconBtn title="Bring to front" onClick={() => useDocStore.getState().bringToFront(id)}><ArrowUpToLine size={14} /></IconBtn>
        <IconBtn title="Delete" danger onClick={() => useDocStore.getState().deleteSelected()}><Trash2 size={14} /></IconBtn>
      </div>
    </NodeToolbar>
  )
}

const Sep = () => <div className="mx-1 h-5 w-px bg-line" />
export function IconBtn({ children, danger, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <button {...p} className={`rounded-md p-1.5 transition hover:bg-card-hi ${danger ? 'text-bad' : 'text-ink/80 hover:text-ink'} ${p.className ?? ''}`}>
      {children}
    </button>
  )
}
