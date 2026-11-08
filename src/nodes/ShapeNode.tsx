import { memo } from 'react'
import { NodeResizer, type NodeProps } from '@xyflow/react'
import type { ShapeNodeT } from '../types'
import { SHAPES } from '../../shared/shapeKinds'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { Handles } from './Handles'
import { FloatingToolbar } from '../components/FloatingToolbar'
import { ShapeSvg } from '../lib/ShapeSvg'

function ShapeNodeImpl({ id, data, selected, width, height }: NodeProps<ShapeNodeT>) {
  const { shape, color, label } = data
  const def = SHAPES[shape] ?? SHAPES.process
  const w = width ?? def.width, h = height ?? def.height
  const [t, r, b, l] = def.inset
  const small = shape === 'connector' || shape === 'offpage'

  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={color} shape={shape} />
      <NodeResizer isVisible={selected} minWidth={small ? 32 : 80} minHeight={small ? 32 : 40} keepAspectRatio={shape === 'connector'} />
      <Handles />
      <div className="relative h-full w-full" style={{ filter: selected ? undefined : 'drop-shadow(0 6px 14px #0007)' }}>
        <ShapeSvg kind={shape} color={color} width={w} height={h} selected={selected} className="absolute inset-0" />
        <div
          className="absolute flex items-center justify-center"
          style={{ top: `${t * 100}%`, right: `${r * 100}%`, bottom: `${b * 100}%`, left: `${l * 100}%` }}
        >
          <EditableText
            value={label}
            onCommit={(v) => useDocStore.getState().updateNodeData(id, { label: v })}
            className={`w-full text-center font-semibold leading-tight text-ink ${small ? 'text-[12px]' : 'text-[13px]'}`}
          />
        </div>
      </div>
    </>
  )
}
export const ShapeNode = memo(ShapeNodeImpl)
