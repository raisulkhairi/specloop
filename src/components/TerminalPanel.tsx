import { useCallback, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Image as ImageIcon, RotateCw, TerminalSquare, X } from 'lucide-react'
import '@xterm/xterm/css/xterm.css'
import { useDocStore } from '../store/useDocStore'
import { executeTool } from '../agent/canvasTools'
import { getImageBlob } from '../lib/imageStore'

// Gambar yang dipilih dikirim sebagai file supaya `claude` bisa melihatnya; hanya saat pilihan gambar berubah.
let sentImages = ''
async function pushSelectedImages() {
  const ids = [...new Set(useDocStore.getState().nodes.filter((n) => n.selected && n.type === 'image').map((n) => (n.data as { imageId: string }).imageId))]
  const key = ids.join(',')
  if (key === sentImages) return
  sentImages = key
  await Promise.all(ids.map(async (id) => {
    const blob = await getImageBlob(id)
    if (blob) await fetch(`/api/context/image/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob }).catch(() => {})
  }))
}

// Kirim kanvas yang dibuka ke server (gambar base64 diganti placeholder agar ringan)
async function pushContext() {
  await pushSelectedImages()
  const s = useDocStore.getState()
  const name = s.currentId ? s.docs[s.currentId]?.name : undefined
  const body = JSON.stringify({ name, nodes: s.nodes, edges: s.edges }, (_k, v) => (typeof v === 'string' && v.startsWith('data:') ? '[image]' : v))
  await fetch('/api/context', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {})
}

/** Terminal di dalam editor: menjalankan `claude` (sesi login) di folder project lewat WebSocket → PTY. */
const MIN_H = 120
const maxH = () => Math.max(MIN_H, window.innerHeight - 160)
const clampH = (h: number) => Math.min(maxH(), Math.max(MIN_H, h))

export function TerminalPanel({ onClose }: { onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(() => clampH(Number(localStorage.getItem('terminalHeight')) || 288))
  const heightRef = useRef(height)

  // Drag handle di tepi atas: tarik ke atas = lebih tinggi
  const startDrag = useCallback((e: React.PointerEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const startH = heightRef.current
    const move = (ev: PointerEvent) => {
      const h = clampH(startH + (startY - ev.clientY))
      heightRef.current = h
      setHeight(h)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.style.userSelect = ''
      localStorage.setItem('terminalHeight', String(heightRef.current))
    }
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }, [])
  const [session, setSession] = useState(0) // naik = mulai sesi baru

  useEffect(() => {
    const el = host.current
    if (!el) return
    sentImages = ''
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      theme: { background: '#0f1117' },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)
    fit.fit()
    term.focus()

    let cancelled = false
    let ws: WebSocket | null = null
    const send = (m: object) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m))
    const sendSize = () => send({ type: 'resize', cols: term.cols, rows: term.rows })

    // sinkronkan kanvas ke server (debounce) selama terminal terbuka
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsub = useDocStore.subscribe((s, prev) => {
      if (s.nodes === prev.nodes && s.edges === prev.edges && s.currentId === prev.currentId) return
      clearTimeout(timer)
      timer = setTimeout(pushContext, 150)
    })

    // jembatan: claude memanggil tool kanvas → dieksekusi di sini (store yang sama dengan AI Agent)
    const bridge = new EventSource('/api/bridge')
    bridge.onmessage = async (e) => {
      const { id, name, input } = JSON.parse(e.data) as { id: string; name: string; input: unknown }
      let ok = false
      let content = ''
      try {
        if (name !== 'get_canvas') useDocStore.getState().snapshot() // satu langkah undo per panggilan
        const r = executeTool(name, input)
        ok = r.ok
        content = r.content
      } catch (err) {
        content = `Error: ${(err as Error).message}`
      }
      fetch('/api/bridge/result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ok, content }) }).catch(() => {})
    }

    // file konteks harus sudah ada sebelum `claude` dijalankan
    pushContext().then(() => {
      if (cancelled) return
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/api/terminal?cols=${term.cols}&rows=${term.rows}`)
      attach(ws)
    })

    const attach = (ws: WebSocket) => {
    ws.onmessage = (e) => term.write(typeof e.data === 'string' ? e.data : '')
    ws.onclose = () => term.write('\r\n\x1b[90m[koneksi terminal terputus]\x1b[0m\r\n')
    ws.onopen = sendSize
    }
    const onData = term.onData((data) => send({ type: 'input', data }))

    const ro = new ResizeObserver(() => { try { fit.fit(); sendSize() } catch { /* panel belum terukur */ } })
    ro.observe(el)

    return () => {
      cancelled = true
      clearTimeout(timer)
      unsub()
      bridge.close()
      ro.disconnect()
      onData.dispose()
      ws?.close()
      term.dispose()
    }
  }, [session])

  return (
    <div className="relative flex shrink-0 flex-col border-t border-line bg-[#0f1117]" style={{ height }}>
      <div onPointerDown={startDrag} className="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize hover:bg-white/20" title="Tarik untuk mengubah tinggi" />
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-white/10 px-3 text-xs text-white/70">
        <TerminalSquare size={14} /> <span className="font-semibold">Claude Code</span>
        <span className="text-white/40">· folder project</span>
        <FocusChip />
        <div className="ml-auto flex items-center gap-1">
          <button onClick={() => setSession((n) => n + 1)} className="rounded p-1 hover:bg-white/10" title="Mulai ulang sesi"><RotateCw size={14} /></button>
          <button onClick={onClose} className="rounded p-1 hover:bg-white/10" title="Tutup terminal"><X size={14} /></button>
        </div>
      </div>
      <div ref={host} className="min-h-0 flex-1 px-2 py-1" />
    </div>
  )
}

/** Menunjukkan elemen yang sedang jadi fokus AI (ikut dikirim ke setiap pesan di terminal). */
function FocusChip() {
  const label = useDocStore((s) => {
    const sel = s.nodes.filter((n) => n.selected)
    if (!sel.length) return null
    const imgs = sel.filter((n) => n.type === 'image')
    if (sel.length === 1 && imgs.length === 1) return `gambar "${(imgs[0].data as { name?: string }).name || 'tanpa nama'}"`
    return imgs.length ? `${sel.length} elemen (${imgs.length} gambar)` : `${sel.length} elemen`
  })
  if (!label) return <span className="ml-2 truncate text-white/30">Klik elemen/gambar di kanvas untuk menjadikannya fokus AI</span>
  return (
    <span className="ml-2 flex min-w-0 items-center gap-1 rounded-full bg-violet/20 px-2 py-0.5 text-violet-soft" title="Elemen ini otomatis ikut dikirim ke Claude di setiap pesan">
      {label.includes('gambar') && <ImageIcon size={12} />}
      <span className="truncate">Fokus: {label}</span>
    </span>
  )
}
