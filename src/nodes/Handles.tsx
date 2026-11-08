import { Handle, Position } from '@xyflow/react'

/** 4 handle di setiap sisi; ConnectionMode.Loose membuat semuanya bisa jadi source/target. */
export function Handles() {
  return (
    <>
      <Handle type="source" position={Position.Top} id="t" />
      <Handle type="source" position={Position.Right} id="r" />
      <Handle type="source" position={Position.Bottom} id="b" />
      <Handle type="source" position={Position.Left} id="l" />
    </>
  )
}
