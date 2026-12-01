import { Handle, Position } from '@xyflow/react'

/** 4 handles, one per side; ConnectionMode.Loose lets each of them be a source/target. */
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
