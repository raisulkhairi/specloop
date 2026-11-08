import { BaseEdge, EdgeLabelRenderer, Position, useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { useEdgeRoute } from '../components/EdgeRoutes'
import { edgeStyleOf, type AppEdge } from '../types'
import { ArrowMarker, linePath, strokeProps } from '../lib/linePath'
import { usePresentation } from '../store/usePresentation'
import { relationEnds, sideDir } from '../lib/crowfoot'

type Side = { x: number; y: number; pos: Position }

export function anchors(a: InternalNode, b: InternalNode): [Side, Side] {
  const aw = a.measured.width ?? 0, ah = a.measured.height ?? 0
  const bw = b.measured.width ?? 0, bh = b.measured.height ?? 0
  const ap = a.internals.positionAbsolute, bp = b.internals.positionAbsolute
  const ac = { x: ap.x + aw / 2, y: ap.y + ah / 2 }
  const bc = { x: bp.x + bw / 2, y: bp.y + bh / 2 }
  const dx = bc.x - ac.x, dy = bc.y - ac.y
  // Pilih sisi berdasarkan sumbu dominan (dinormalisasi dengan ukuran node) — cocok untuk flowchart
  const vertical = Math.abs(dy) / (ah + bh) >= (Math.abs(dx) / (aw + bw)) * 0.9
  if (vertical) {
    const down = dy >= 0
    return [
      { x: ac.x, y: down ? ap.y + ah : ap.y, pos: down ? Position.Bottom : Position.Top },
      { x: bc.x, y: down ? bp.y : bp.y + bh, pos: down ? Position.Top : Position.Bottom },
    ]
  }
  const right = dx >= 0
  return [
    { x: right ? ap.x + aw : ap.x, y: ac.y, pos: right ? Position.Right : Position.Left },
    { x: right ? bp.x : bp.x + bw, y: bc.y, pos: right ? Position.Left : Position.Right },
  ]
}

/** Edge yang menempel ke sisi node terdekat, dengan gaya (siku/lurus/lengkung, putus-putus, kepala panah, warna). */
export function FloatingEdge({ id, source, target, label, selected, data }: EdgeProps<AppEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  const route = useEdgeRoute(id)
  const pres = usePresentation((s) => (s.active ? (s.edgeState.get(id) ?? 'future') : null))
  if (!s || !t) return null
  // panah yang sedang dipresentasikan: ungu + animasi aliran
  const style = pres === 'current' ? { ...edgeStyleOf(data), color: '#a78bfa', animated: true } : edgeStyleOf(data)
  // rute dari router (menghindari shape); fallback ke garis sederhana bila belum tersedia
  let path: string, lx: number, ly: number
  let ends: [{ x: number; y: number }, string, { x: number; y: number }, string]
  if (route) {
    path = route.path; lx = route.label.x; ly = route.label.y
    ends = [route.points[0], route.sourceSide, route.points[route.points.length - 1], route.targetSide]
  } else {
    const [a, b] = anchors(s, t); [path, lx, ly] = linePath(style.line, a, b)
    ends = [a, a.pos, b, b.pos]
  }
  // relasi ERD: tanpa kepala panah, ujungnya notasi crow's foot (1 / N, opsional = lingkaran)
  const rel = data?.relation
  const crow = rel ? relationEnds(rel, !!data?.optional, ends[0], sideDir(ends[1]), ends[2], sideDir(ends[3])) : null
  const text = typeof label === 'string' ? label : ''
  const tone = /^(ya|yes|true|ok|benar|valid)/i.test(text) ? 'ok' : /^(tidak|no|false|gagal|invalid|salah)/i.test(text) ? 'bad' : 'neutral'
  const toneCls = tone === 'ok' ? 'border-ok/50 text-ok bg-[#0d1f1a]' : tone === 'bad' ? 'border-bad/50 text-bad bg-[#241216]' : 'border-line-hi text-ink/80 bg-card'
  const markerId = `mk-${id}`
  const sp = strokeProps(rel ? { ...style, arrow: 'none' } : style, markerId)

  return (
    <>
      <ArrowMarker id={markerId} color={style.color} />
      <BaseEdge id={id} path={path} {...sp} interactionWidth={18} />
      {crow?.map((c, i) => (
        <g key={i} pointerEvents="none">
          <path d={c.d} fill="none" stroke={style.color} strokeWidth={2} strokeLinecap="round" />
          {c.circle && <circle {...c.circle} fill="#0b0f19" stroke={style.color} strokeWidth={1.8} />}
        </g>
      ))}
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan absolute transition-opacity duration-300"
          data-edge-id={id}
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, pointerEvents: 'all', opacity: pres === 'future' ? 0.15 : pres === 'past' ? 0.6 : 1 }}
        >
          {text || selected ? (
            <div className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-medium ${toneCls} ${selected ? 'ring-1 ring-violet' : ''}`}>
              <EditableText value={text} placeholder="label" onCommit={(v) => useDocStore.getState().updateEdgeLabel(id, v)} className="min-w-6 whitespace-nowrap" />
            </div>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  )
}
