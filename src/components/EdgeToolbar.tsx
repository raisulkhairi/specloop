import { useLayoutEffect, useRef, useState } from 'react'
import { useInternalNode, useStore } from '@xyflow/react'
import { useDocStore } from '../store/useDocStore'
import { edgeStyleOf, type AppEdge } from '../types'
import { anchors } from '../nodes/FloatingEdge'
import { linePath } from '../lib/linePath'
import { Btn, EdgeStyleControls } from './EdgeStyleControls'
import { ArrowLeftRight, RotateCcw, Trash2 } from 'lucide-react'
import { CARDINALITIES, flipCard, type Cardinality } from '../../shared/erd'
import { COLORS } from '../types'
import { useEdgeRoute } from './EdgeRoutes'

/**
 * Style toolbar for the selected edge. Rendered in screen coordinates (above all nodes,
 * its size does not follow the zoom) and clamped so it always stays visible inside the canvas.
 */
export function EdgeToolbar() {
  const edge = useDocStore((s) => {
    const sel = s.edges.filter((e) => e.selected)
    return sel.length === 1 && !s.nodes.some((n) => n.selected) ? sel[0] : null
  })
  return edge ? <Toolbar key={edge.id} edge={edge} /> : null
}

function Toolbar({ edge }: { edge: AppEdge }) {
  const s = useInternalNode(edge.source)
  const t = useInternalNode(edge.target)
  const [tx, ty, zoom] = useStore((st) => st.transform)
  const width = useStore((st) => st.width)
  const route = useEdgeRoute(edge.id)
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(420)
  useLayoutEffect(() => { if (ref.current) setW(ref.current.offsetWidth) }, [])
  if (!s || !t) return null

  const style = edgeStyleOf(edge.data)
  let lx: number, ly: number
  if (route) { lx = route.label.x; ly = route.label.y }
  else { const [a, b] = anchors(s, t); [, lx, ly] = linePath(style.line, a, b) }
  const sx = lx * zoom + tx
  const sy = ly * zoom + ty
  const left = Math.min(Math.max(sx - w / 2, 8), Math.max(8, width - w - 8))
  const top = Math.max(sy - 64, 8)

  const remove = () => {
    const st = useDocStore.getState()
    st.snapshot()
    st.setGraph(st.nodes, st.edges.filter((e) => e.id !== edge.id))
  }
  const change = (patch: Record<string, unknown>) => {
    const st = useDocStore.getState()
    st.snapshot()
    st.updateEdgeData(edge.id, patch)
  }

  return (
    <div ref={ref} className="pointer-events-auto absolute z-[1001] whitespace-nowrap" style={{ left, top }}>
      {edge.data?.relation ? (
        <RelationControls edge={edge} onChange={change} onDelete={remove} />
      ) : (
        <EdgeStyleControls style={style} onChange={change} onDelete={remove}>
          {edge.data?.waypoints?.length ? (
            <Btn title="Restore automatic routing (line was adjusted manually)" onClick={() => {
              const st = useDocStore.getState()
              st.snapshot()
              st.setGraph(st.nodes, st.edges.map((e) => {
                if (e.id !== edge.id) return e
                const { waypoints: _w, ...data } = e.data ?? {}
                return { ...e, data }
              }))
            }}><RotateCcw size={14} /></Btn>
          ) : null}
        </EdgeStyleControls>
      )}
    </div>
  )
}

const CARD_LABEL: Record<Cardinality, string> = { '1-1': '1 : 1', '1-n': '1 : N', 'n-1': 'N : 1', 'n-n': 'N : N' }
const REL_COLORS = ['#7c8aa5', ...COLORS.filter((c) => c !== '#64748b')]

/** ERD relation controls: cardinality, optional, reverse direction, color. */
function RelationControls({ edge, onChange, onDelete }: { edge: AppEdge; onChange: (p: Record<string, unknown>) => void; onDelete: () => void }) {
  const d = edge.data!
  const flip = () => {
    const st = useDocStore.getState()
    st.snapshot()
    st.setGraph(st.nodes, st.edges.map((e) => (e.id !== edge.id ? e : {
      ...e, source: e.target, target: e.source,
      data: { ...e.data, relation: flipCard(d.relation!), sourceColumn: d.targetColumn, targetColumn: d.sourceColumn },
    })))
  }
  return (
    <div className="nodrag nopan flex items-center gap-1 rounded-xl border border-line bg-card/95 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur" onPointerDown={(e) => e.stopPropagation()}>
      <span className="mr-0.5 font-mono text-[10.5px] text-dim">Relation</span>
      <div className="flex rounded-lg bg-bg/60 p-0.5">
        {CARDINALITIES.map((c) => (
          <Btn key={c} title={`Cardinality ${CARD_LABEL[c]} (source : target)`} active={d.relation === c} onClick={() => onChange({ relation: c })}>
            <span className="px-0.5 font-mono text-[10.5px]">{CARD_LABEL[c]}</span>
          </Btn>
        ))}
      </div>
      <Btn title="Optional (may have no counterpart) — marked with a circle" active={!!d.optional} onClick={() => onChange({ optional: !d.optional })}>
        <span className="px-0.5 font-mono text-[10.5px]">0..</span>
      </Btn>
      <Btn title="Reverse relation direction" onClick={flip}><ArrowLeftRight size={14} /></Btn>
      <div className="mx-0.5 h-5 w-px bg-line" />
      {REL_COLORS.map((c) => (
        <button key={c} title={c} onClick={() => onChange({ color: c })} className={`h-4 w-4 rounded-full border-2 transition hover:scale-110 ${c === (d.color ?? REL_COLORS[0]) ? 'border-white' : 'border-transparent'}`} style={{ background: c }} />
      ))}
      <div className="mx-0.5 h-5 w-px bg-line" />
      <Btn title="Delete relation" onClick={onDelete} danger><Trash2 size={14} /></Btn>
    </div>
  )
}
