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
  /** tombol "Salin kode embed" (default tampil; komentar tidak bisa di-embed) */
  embed?: boolean
}


/** Toolbar kontekstual di atas node terpilih — pengganti panel properti. */
export function FloatingToolbar({ id, selected, color, palette = 'main', shape, fontSize, children, embed = true }: Props) {
  const multi = useDocStore((s) => s.nodes.filter((n) => n.selected).length > 1)
  const set = (patch: Record<string, unknown>) => {
    const st = useDocStore.getState()
    st.snapshot()
    st.updateNodeData(id, patch)
  }
  const colors = palette === 'sticky' ? STICKY_COLORS : COLORS
  /** Ganti shape; jika ukuran node masih default shape lama, pakai ukuran default shape baru. */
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
              {/* hanya bentuk dasar; bentuk lanjutan milik node ini (dokumen lama/import) tetap tampil agar nilainya valid */}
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
        <IconBtn title="Salin link elemen — tempel di komentar untuk merujuk elemen ini" onClick={() => copyElementLinks([id])}><Link2 size={14} /></IconBtn>
        {embed && <IconBtn
          title="Salin kode embed — tempel di Doc (mis. PRD); tampilan di Doc ikut berubah saat elemen ini diedit"
          onClick={() => {
            const doc = useDocStore.getState().currentId
            if (!doc) return
            navigator.clipboard.writeText(embedSnippet({ doc, node: id })).then(() => toast('Kode embed disalin — tempel di Doc', 'success'), () => toast('Gagal menyalin', 'error'))
          }}
        ><Blocks size={14} /></IconBtn>}
        <IconBtn title="Duplikat" onClick={() => useDocStore.getState().duplicateNode(id)}><Copy size={14} /></IconBtn>
        <IconBtn title="Bawa ke depan" onClick={() => useDocStore.getState().bringToFront(id)}><ArrowUpToLine size={14} /></IconBtn>
        <IconBtn title="Hapus" danger onClick={() => useDocStore.getState().deleteSelected()}><Trash2 size={14} /></IconBtn>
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
