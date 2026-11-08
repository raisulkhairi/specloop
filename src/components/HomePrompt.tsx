import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowUp, Sparkles, X } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { setPendingPrompt } from '../store/pendingPrompt'
import { imageFiles } from '../lib/insertImages'
import { MAX_IMAGES } from '../agent/useAgent'

/** Judul desain dari prompt (± 40 karakter, dipotong di batas kata). */
const titleFrom = (text: string) => {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= 40) return t
  const cut = t.slice(0, 40)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : 40)}…`
}

/** Kotak chat AI di Home: membuat project baru lalu Editor mengirim prompt ini ke AI Agent. */
export function HomePrompt({ onOpenProject }: { onOpenProject: (projectId: string, docId: string) => void }) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [over, setOver] = useState(false)
  const [health, setHealth] = useState<{ hasKey: boolean } | null | 'down'>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  // placeholder pendek di layar sempit supaya tidak terpotong
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 520px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 520px)')
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  useEffect(() => {
    fetch('/api/health').then((r) => (r.ok ? r.json() : 'down')).then(setHealth).catch(() => setHealth('down'))
  }, [])

  // tinggi textarea mengikuti isi
  useEffect(() => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text])

  const previews = useMemo(() => files.map((f) => ({ f, url: URL.createObjectURL(f) })), [files])
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews])

  const addFiles = (list: File[]) => {
    if (!list.length) return
    setFiles((cur) => [...cur, ...list].slice(0, MAX_IMAGES))
    taRef.current?.focus()
  }

  const unavailable = health === 'down' || (health !== null && !health.hasKey)
  const canSend = (text.trim().length > 0 || files.length > 0) && !unavailable

  const submit = (override?: string) => {
    const prompt = (override ?? text).trim() || (files.length ? 'Ubah gambar ini menjadi flowchart yang rapi' : '')
    if (!prompt || unavailable) return
    const title = titleFrom(prompt)
    const { projectId, docId } = useDocStore.getState().createProject({ name: title, docName: title })
    setPendingPrompt({ docId, text: prompt, files })
    onOpenProject(projectId, docId)
  }

  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <Sparkles size={17} className="text-violet-soft" />
        <h2 className="text-[17px] font-semibold">Tanya AI Agent</h2>
        <span className="rounded-md border border-violet/40 bg-violet/15 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-violet-soft">AI</span>
      </div>

      <div
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { const f = imageFiles(e.dataTransfer.files); if (f.length) { e.preventDefault(); addFiles(f) } setOver(false) }}
        className={`rounded-[20px] border bg-card/50 p-4 transition focus-within:border-violet/60 ${over ? 'border-violet bg-violet/10' : 'border-violet/25'}`}
      >
        {previews.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {previews.map(({ f, url }, i) => (
              <div key={url} className="flex items-center gap-2 rounded-lg border border-line bg-bg/70 py-1 pl-1 pr-1.5 font-mono text-[11.5px] text-ink/90">
                <img src={url} alt="" className="h-7 w-7 rounded object-cover" />
                <span className="max-w-40 truncate">{f.name || 'gambar.png'}</span>
                <span className="text-dim">({Math.max(1, Math.round(f.size / 1024))} KB)</span>
                <button title="Hapus" onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} className="rounded p-0.5 text-muted hover:bg-card-hi hover:text-ink"><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-3">
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { const f = imageFiles(e.clipboardData.files); if (f.length) { e.preventDefault(); addFiles(f) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (canSend) submit() } }}
          rows={1}
          placeholder={narrow ? 'Jelaskan diagrammu…' : 'Jelaskan diagram yang ingin kamu buat…'}
          aria-label="Jelaskan diagram yang ingin kamu buat"
          className="min-h-12 flex-1 resize-none rounded-xl border border-line bg-bg/60 px-4 py-3 text-[15px] leading-relaxed outline-none placeholder:text-dim focus:border-violet/50"
        />
          <button
            onClick={() => submit()}
            disabled={!canSend}
            title="Kirim ke AI Agent"
            className="grad glow mb-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition disabled:opacity-40 disabled:shadow-none"
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </div>

      {unavailable && (
        <div className="mt-3 flex items-center gap-2 text-[12.5px] text-amber-200">
          <AlertTriangle size={14} />
          {health === 'down' ? 'Server AI belum berjalan — jalankan `npm run dev`.' : 'API key AI belum di-set (AI_API_KEY di .env).'}
        </div>
      )}

    </section>
  )
}
