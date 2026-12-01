import { memo, useRef } from 'react'
import { NodeResizer, useReactFlow, type NodeProps } from '@xyflow/react'
import { Columns3, LayoutGrid, Plus, Rows3, X } from 'lucide-react'
import type { AppNode, SwimlaneNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'
import { POOL_TITLE_H } from '../lib/nodeFactory'
import { addLane, applyPoolLayout, LANE_HEAD, LANE_MIN, laneBands, removeLane, resizeLane } from '../lib/swimlane'
import { reassignDropped } from '../lib/frames'
import { uid } from '../lib/id'
import { Handles } from './Handles'

/** Change nodes in a single undo step. */
const commit = (fn: (nodes: AppNode[]) => AppNode[]) => {
  const st = useDocStore.getState()
  st.snapshot()
  st.setGraph(fn(st.nodes), st.edges)
}

/**
 * Swimlane (pool): lanes contain nodes; a node dropped onto a lane band becomes its member and moves
 * together with the pool. The lines between lanes can be dragged to change lane thickness.
 */
function SwimlaneNodeImpl({ id, data, selected, width, height, positionAbsoluteX, positionAbsoluteY }: NodeProps<SwimlaneNodeT>) {
  const { color, title, orientation, lanes } = data
  const horiz = orientation === 'horizontal'
  const w = width ?? 0, h = height ?? 0
  // bands relative to the node (pool at 0,0)
  const bands = laneBands({ id, type: 'swimlane', position: { x: 0, y: 0 }, width: w, height: h, data } as SwimlaneNodeT)
  const { screenToFlowPosition } = useReactFlow()
  const drag = useRef<number | null>(null)

  const setLane = (laneId: string, label: string) =>
    useDocStore.getState().updateNodeData(id, { lanes: lanes.map((l) => (l.id === laneId ? { ...l, label } : l)) })

  const onDividerDown = (i: number) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault()
    useDocStore.getState().snapshot()
    drag.current = i
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const onDividerMove = (e: React.PointerEvent) => {
    const i = drag.current
    if (i === null) return
    const p = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const b = bands[i]
    const size = horiz ? p.y - (positionAbsoluteY + b.y1) : p.x - (positionAbsoluteX + b.x1)
    const st = useDocStore.getState()
    st.setGraph(resizeLane(st.nodes, id, i, size), st.edges)
  }
  const onDividerUp = (e: React.PointerEvent) => {
    drag.current = null
    ;(e.target as Element).releasePointerCapture(e.pointerId)
  }

  const removeAt = (i: number) => commit((nodes) => {
    const gone = lanes[i].members
    // the deleted lane's contents join whichever lane they now sit in
    return reassignDropped(removeLane(nodes, id, i), gone)
  })

  return (
    <>
      {/* hidden connection handles: only so old arrows attached to the pool still render (see index.css) */}
      <Handles />
      <FloatingToolbar id={id} selected={selected} color={color}>
        <IconBtn title="Add lane" onClick={() => commit((n) => addLane(n, id, `Lane ${lanes.length + 1}`, `${id}_${uid('l').slice(2)}`))}>
          <span className="flex items-center gap-1 text-xs"><Plus size={14} />Lane</span>
        </IconBtn>
        <IconBtn
          title={horiz ? 'Switch to vertical lanes (flow top → bottom)' : 'Switch to horizontal lanes (flow left → right)'}
          onClick={() => commit((n) => applyPoolLayout(n, useDocStore.getState().edges, id, horiz ? 'vertical' : 'horizontal'))}
        >
          {horiz ? <Columns3 size={14} /> : <Rows3 size={14} />}
        </IconBtn>
        <IconBtn title="Tidy lane contents" onClick={() => commit((n) => applyPoolLayout(n, useDocStore.getState().edges, id))}><LayoutGrid size={14} /></IconBtn>
      </FloatingToolbar>
      <NodeResizer
        isVisible={selected}
        minWidth={horiz ? 320 : LANE_MIN * lanes.length}
        minHeight={horiz ? POOL_TITLE_H + LANE_MIN * lanes.length : 260}
        lineStyle={{ borderColor: 'transparent' }}
      />
      <div className="relative h-full w-full overflow-hidden rounded-xl border-2" style={{ borderColor: `${color}${selected ? 'ee' : '99'}`, background: `${color}0d` }}>
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 px-3" style={{ height: POOL_TITLE_H, background: `${color}26`, borderBottom: `1px solid ${color}66` }}>
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />
          <EditableText value={title} placeholder="Process name" onCommit={(v) => useDocStore.getState().updateNodeData(id, { title: v.trim() })} className="min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold text-ink" />
          <span className="shrink-0 font-mono text-[10px] text-ink/50">{lanes.length} {lanes.length === 1 ? 'lane' : 'lanes'}</span>
        </div>

        {bands.map((b, i) => (
          <div
            key={b.lane.id}
            className="absolute"
            style={{
              left: b.x1, top: b.y1, width: b.x2 - b.x1, height: b.y2 - b.y1,
              background: i % 2 ? `${color}0a` : 'transparent',
              ...(i > 0 ? (horiz ? { borderTop: `1px solid ${color}55` } : { borderLeft: `1px solid ${color}55` }) : {}),
            }}
          >
            <div
              className="group absolute flex items-center justify-center"
              style={horiz
                ? { left: 0, top: 0, bottom: 0, width: LANE_HEAD, background: `${color}1a`, borderRight: `1px solid ${color}55` }
                : { left: 0, right: 0, top: POOL_TITLE_H, height: LANE_HEAD, background: `${color}1a`, borderBottom: `1px solid ${color}55` }}
            >
              <div style={horiz ? { writingMode: 'vertical-rl', transform: 'rotate(180deg)', maxHeight: '100%' } : { maxWidth: '100%' }} className="overflow-hidden px-1">
                <EditableText value={b.lane.label} placeholder="Lane" onCommit={(v) => setLane(b.lane.id, v.trim())} className="truncate whitespace-nowrap text-center text-[12.5px] font-semibold text-ink/90" />
              </div>
              {selected && lanes.length > 1 && (
                <button
                  title="Delete lane (its contents are kept)"
                  onClick={(e) => { e.stopPropagation(); removeAt(i) }}
                  className={`nodrag absolute grid h-5 w-5 place-items-center rounded-md bg-card/90 text-muted hover:text-bad ${horiz ? 'left-1/2 top-1 -translate-x-1/2' : 'right-1 top-1/2 -translate-y-1/2'}`}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        ))}

        {/* draggable dividers for changing lane thickness */}
        {selected && bands.slice(0, -1).map((b, i) => (
          <div
            key={`d-${b.lane.id}`}
            title="Drag to change lane thickness"
            className={`nodrag absolute z-10 ${horiz ? 'cursor-row-resize' : 'cursor-col-resize'}`}
            style={horiz ? { left: 0, right: 0, top: b.y2 - 4, height: 8 } : { top: POOL_TITLE_H, bottom: 0, left: b.x2 - 4, width: 8 }}
            onPointerDown={onDividerDown(i)}
            onPointerMove={onDividerMove}
            onPointerUp={onDividerUp}
          >
            <div className="absolute rounded-full opacity-0 transition hover:opacity-100" style={{ background: color, ...(horiz ? { left: '45%', width: '10%', top: 2, height: 4 } : { top: '45%', height: '10%', left: 2, width: 4 }) }} />
          </div>
        ))}
      </div>
    </>
  )
}
export const SwimlaneNode = memo(SwimlaneNodeImpl)
