import { useEffect, useRef, useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { ChevronLeft, ChevronRight, Crosshair, Maximize, Minimize, Pause, Play, X } from 'lucide-react'
import { usePresentation } from '../store/usePresentation'
import { useDocStore } from '../store/useDocStore'
import { focusRect } from '../lib/presentation'
import { layoutSequence } from '../../shared/sequence'

const AUTOPLAY_MS = 2200
const MIN_VIEW = { width: 980, height: 560 } // kamera tidak memperbesar node kecil berlebihan (zoom ±1–1.5×)

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

/** Bar kontrol + pengendali kamera, keyboard dan autoplay selama mode presentasi. */
export function PresentationBar() {
  const { active, steps, index, playing, follow } = usePresentation()
  const p = usePresentation.getState
  const { fitBounds, fitView } = useReactFlow()
  const [full, setFull] = useState(!!document.fullscreenElement)

  // kamera mengikuti langkah aktif
  useEffect(() => {
    if (!active || !follow) return
    const step = steps[index]
    if (!step) return
    const { nodes, edges } = useDocStore.getState()
    const node = nodes.find((n) => n.id === step.nodeId)
    let msgY: number | undefined
    if (node?.type === 'sequence' && step.msg !== undefined && step.msg >= 0) {
      const row = layoutSequence(node.data).rows[step.msg]
      msgY = row?.note ? (row.note.y1 + row.note.y2) / 2 : row?.y
    }
    const r = focusRect(step, nodes, edges, msgY)
    if (!r) return
    const w = Math.max(r.width, MIN_VIEW.width), h = Math.max(r.height, MIN_VIEW.height)
    fitBounds({ x: r.x - (w - r.width) / 2, y: r.y - (h - r.height) / 2, width: w, height: h }, { padding: 0.2, duration: 550 })
  }, [active, follow, steps, index, fitBounds])

  // autoplay
  useEffect(() => {
    if (!active || !playing) return
    const t = setInterval(() => p().next(), AUTOPLAY_MS)
    return () => clearInterval(t)
  }, [active, playing, p])

  // keyboard
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const k = e.key
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) { e.preventDefault(); p().setPlaying(false); p().next() }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); p().setPlaying(false); p().prev() }
      else if (k === 'Home') { e.preventDefault(); p().go(0) }
      else if (k === 'End') { e.preventDefault(); p().go(p().steps.length - 1) }
      else if (k.toLowerCase() === 'p') p().setPlaying(!p().playing)
      else if (k === 'Escape' && !document.fullscreenElement) p().stop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, p])

  // keluar: tampilkan lagi seluruh diagram (hanya saat transisi aktif → selesai)
  const wasActive = useRef(active)
  useEffect(() => {
    const was = wasActive.current
    wasActive.current = active
    if (active || !was) return
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    const t = setTimeout(() => fitView({ padding: 0.2, duration: 400 }), 60)
    return () => clearTimeout(t)
  }, [active, fitView])

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  if (!active) return null
  const step = steps[index]
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex flex-col items-center gap-2">
      {index === 0 && <p className="rounded-full border border-line bg-card/90 px-3 py-1 font-mono text-[10.5px] text-muted">← → / Spasi navigasi · P putar · Esc keluar</p>}
      <div className="pointer-events-auto flex w-[min(720px,92vw)] flex-col overflow-hidden rounded-2xl border border-line bg-card/95 shadow-2xl shadow-black/60 backdrop-blur">
        <div className="flex items-center gap-1.5 px-2.5 py-2">
          <Btn title="Sebelumnya (←)" disabled={index === 0} onClick={() => { p().setPlaying(false); p().prev() }}><ChevronLeft size={18} /></Btn>
          <Btn title={playing ? 'Jeda (P)' : 'Putar otomatis (P)'} onClick={() => p().setPlaying(!playing)} primary>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </Btn>
          <Btn title="Berikutnya (→)" disabled={index >= steps.length - 1} onClick={() => { p().setPlaying(false); p().next() }}><ChevronRight size={18} /></Btn>
          <span className="ml-1 shrink-0 font-mono text-[11.5px] text-muted">{index + 1} / {steps.length}</span>
          <p className={`mx-2 min-w-0 flex-1 truncate text-[13.5px] font-medium ${step?.revisit ? 'text-muted' : 'text-ink'}`} title={step?.label}>{step?.label}</p>
          <Btn title={follow ? 'Kamera mengikuti langkah (klik untuk bebas)' : 'Kamera bebas (klik untuk mengikuti)'} active={follow} onClick={() => p().setFollow(!follow)}><Crosshair size={16} /></Btn>
          <Btn title={full ? 'Keluar layar penuh' : 'Layar penuh'} onClick={toggleFull}>{full ? <Minimize size={16} /> : <Maximize size={16} />}</Btn>
          <Btn title="Keluar presentasi (Esc)" onClick={() => p().stop()}><X size={17} /></Btn>
        </div>
        <div className="h-1 bg-bg/70">
          <div className="grad h-full transition-[width] duration-300" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
        </div>
      </div>
    </div>
  )
}

function Btn({ active, primary, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; primary?: boolean }) {
  return (
    <button
      {...props}
      className={`grid h-8 min-w-8 place-items-center rounded-lg px-1.5 transition disabled:opacity-30 ${primary ? 'grad text-white' : active ? 'bg-violet/25 text-violet-soft' : 'text-ink/80 hover:bg-card-hi hover:text-ink'}`}
    />
  )
}
