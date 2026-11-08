import { memo } from 'react'
import type { NodeProps } from '@xyflow/react'
import type { StickyNodeT, TextNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { FloatingToolbar } from '../components/FloatingToolbar'
import { Handles } from './Handles'
import { NodeResizer } from '@xyflow/react'

export const TextNode = memo(function TextNode({ id, data, selected }: NodeProps<TextNodeT>) {
  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color} fontSize={data.fontSize} />
      <Handles />
      <div className={`min-w-16 rounded-md px-2 py-1 ${selected ? 'ring-1 ring-violet' : ''}`}>
        <EditableText
          value={data.text}
          onCommit={(v) => useDocStore.getState().updateNodeData(id, { text: v })}
          className="text-left font-bold tracking-tight"
          style={{ color: data.color === '#64748b' ? '#94a3b8' : data.color, fontSize: data.fontSize, lineHeight: 1.15 }}
        />
      </div>
    </>
  )
})

export const StickyNode = memo(function StickyNode({ id, data, selected }: NodeProps<StickyNodeT>) {
  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color} palette="sticky" />
      <NodeResizer isVisible={selected} minWidth={120} minHeight={90} />
      <Handles />
      <div
        className="h-full w-full rounded-md p-3 shadow-[0_10px_24px_-8px_#000a]"
        style={{ background: data.color, transform: 'rotate(-1deg)' }}
      >
        <EditableText
          value={data.text}
          onCommit={(v) => useDocStore.getState().updateNodeData(id, { text: v })}
          className="h-full text-left text-[13px] font-medium leading-snug text-slate-800"
        />
      </div>
    </>
  )
})
