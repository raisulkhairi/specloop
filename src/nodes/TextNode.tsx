import { memo, useCallback, useLayoutEffect, useRef } from 'react'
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

/**
 * Sticky note height follows its content: when the text (e.g. a long paste) overflows the box, the node grows.
 * It only grows — a height the user set by resizing is kept as long as the text fits.
 */
function useAutoGrow(id: string, deps: unknown[]) {
  const box = useRef<HTMLDivElement>(null)
  const fit = useCallback(() => {
    const el = box.current?.querySelector<HTMLElement>('textarea, [data-sticky-text]')
    if (!el) return
    const overflow = el.scrollHeight - el.clientHeight
    if (overflow <= 1) return
    const st = useDocStore.getState()
    const n = st.nodes.find((x) => x.id === id)
    if (!n) return
    const h = (n.height ?? n.measured?.height ?? 0) + overflow
    st.onNodesChange([{ type: 'dimensions', id, dimensions: { width: n.width ?? n.measured?.width ?? 0, height: Math.ceil(h) }, setAttributes: true }])
  }, [id])
  useLayoutEffect(fit, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return { box, fit }
}

export const StickyNode = memo(function StickyNode({ id, data, selected, width }: NodeProps<StickyNodeT>) {
  // onInput: typing / pasting while editing (textarea) → adjust the height immediately
  const { box, fit } = useAutoGrow(id, [data.text, width])
  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color} palette="sticky" />
      <NodeResizer isVisible={selected} minWidth={120} minHeight={90} />
      <Handles />
      <div
        ref={box}
        onInput={() => requestAnimationFrame(fit)}
        className="flex h-full w-full flex-col rounded-md p-3 shadow-[0_10px_24px_-8px_#000a]"
        style={{ background: data.color, transform: 'rotate(-1deg)' }}
      >
        <EditableText
          value={data.text}
          onCommit={(v) => useDocStore.getState().updateNodeData(id, { text: v })}
          className="min-h-0 flex-1 overflow-hidden text-left text-[13px] font-medium leading-snug text-slate-800"
          textProps={{ 'data-sticky-text': '' }}
        />
      </div>
    </>
  )
})
