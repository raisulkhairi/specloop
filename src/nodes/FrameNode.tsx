import { memo } from 'react'
import { NodeResizer, type NodeProps } from '@xyflow/react'
import { Ungroup } from 'lucide-react'
import type { FrameNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { Handles } from './Handles'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'

/** Frame/grup: kotak berjudul di belakang anggotanya. Menggeser frame ikut menggeser anggotanya (lihat Canvas). */
function FrameNodeImpl({ id, data, selected }: NodeProps<FrameNodeT>) {
  const { color, title } = data
  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={color}>
        <IconBtn title="Lepas grup (Ctrl+Shift+G) — isi tetap ada" onClick={() => useDocStore.getState().ungroupFrames([id])}><Ungroup size={14} /></IconBtn>
      </FloatingToolbar>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={80} lineStyle={{ borderColor: 'transparent' }} />
      <Handles />
      <div
        className="h-full w-full rounded-2xl border-2 border-dashed"
        style={{ borderColor: `${color}${selected ? 'ee' : '80'}`, background: `${color}14` }}
      >
        <div className="absolute left-3 right-3 top-2.5 flex">
          <div className="max-w-full rounded-md px-1.5 py-0.5" style={{ background: `${color}2e` }}>
            <EditableText
              value={title}
              placeholder="Judul grup"
              onCommit={(v) => useDocStore.getState().updateNodeData(id, { title: v.trim() })}
              className="truncate text-left text-[12.5px] font-semibold text-ink/90"
            />
          </div>
        </div>
      </div>
    </>
  )
}
export const FrameNode = memo(FrameNodeImpl)
