import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { AlertTriangle, ArrowUp, Brain, CheckCircle2, ChevronDown, Eye, ImagePlus, Loader2, PanelRightClose, Sparkles, Square, Trash2, X, XCircle } from 'lucide-react'
import { useReactFlow } from '@xyflow/react'
import { MAX_IMAGES } from '../agent/useAgent'
import { EDITOR_STARTERS } from '../agent/starters'
import { useImageUrl } from '../lib/imageStore'
import { addImagesToCanvas, imageFiles } from '../lib/insertImages'
import { nodeSize } from '../lib/nodeFactory'
import type { AppNode } from '../types'
import type { useAgent } from '../agent/useAgent'
import type { ChatItem } from '../types'
import { useDocStore } from '../store/useDocStore'
import { useShallow } from 'zustand/react/shallow'

type Agent = ReturnType<typeof useAgent>

const FOLLOW_UPS = ['Tambahkan error handling', 'Ubah kodenya ke TypeScript', 'Rapikan layout kiri → kanan', 'Jelaskan alur ini']

export function AgentPanel({ agent, onCollapse }: { agent: Agent; onCollapse: () => void }) {
  const { items, busy, loaded, send, stop, clear } = agent
  const [input, setInput] = useState('')
  const [health, setHealth] = useState<{ hasKey: boolean; provider: string } | null | 'down'>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const selectedCount = useDocStore((s) => s.nodes.filter((n) => n.selected && n.type !== 'image').length)
  const selectedImages = useDocStore(useShallow((s) => s.nodes.filter((n) => n.selected && n.type === 'image'))) as Extract<AppNode, { type: 'image' }>[]
  const attachRef = useRef<HTMLInputElement>(null)
  const { screenToFlowPosition } = useReactFlow()

  /** Gambar dari input chat → taruh di kanvas (kanan konten) dan pilih, supaya ikut dikirim. */
  const attach = async (files: File[]) => {
    if (!files.length) return
    const st = useDocStore.getState()
    let at: { x: number; y: number }
    if (st.nodes.length) {
      const right = Math.max(...st.nodes.map((n) => n.position.x + nodeSize(n).width))
      const top = Math.min(...st.nodes.map((n) => n.position.y))
      at = { x: right + 320, y: top + 200 }
    } else {
      const el = document.querySelector('.react-flow')?.getBoundingClientRect()
      at = el ? screenToFlowPosition({ x: el.x + el.width / 2, y: el.y + el.height / 2 }) : { x: 0, y: 0 }
    }
    await addImagesToCanvas(files, at)
    taRef.current?.focus()
  }
  const unselect = (id: string) => {
    const st = useDocStore.getState()
    st.setGraph(st.nodes.map((n) => (n.id === id ? ({ ...n, selected: false } as AppNode) : n)), st.edges)
  }

  useEffect(() => {
    fetch('/api/health').then((r) => (r.ok ? r.json() : 'down')).then(setHealth).catch(() => setHealth('down'))
  }, [])
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [items])

  const submit = (text = input) => {
    if (!text.trim() || busy) return
    send(text)
    setInput('')
  }
  const last = items.at(-1)

  return (
    <aside className="flex h-full w-[380px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="grad glow grid h-9 w-9 place-items-center rounded-xl text-white"><Sparkles size={18} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[16px] font-semibold">
            AI Agent
            <span className={`h-2 w-2 rounded-full ${health === 'down' ? 'bg-bad' : busy ? 'animate-pulse bg-amber-400' : 'bg-ok'}`} />
          </div>
          <div className="font-mono text-[11px] text-muted">Asisten kanvas</div>
        </div>
        <button title="Hapus percakapan" onClick={clear} className="rounded-lg p-1.5 text-muted hover:bg-card hover:text-ink"><Trash2 size={16} /></button>
        <button title="Sembunyikan panel" onClick={onCollapse} className="rounded-lg p-1.5 text-muted hover:bg-card hover:text-ink"><PanelRightClose size={17} /></button>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto scroll-thin px-4 py-4">
        {health === 'down' && (
          <Banner>Server agent belum berjalan. Jalankan <code className="font-mono">npm run dev</code> (Vite + API).</Banner>
        )}
        {health && health !== 'down' && !health.hasKey && (
          <Banner>
            API key AI belum di-set. Salin <code className="font-mono">.env.example</code> → <code className="font-mono">.env</code>, isi <b>AI_API_KEY</b>, lalu restart server.
          </Banner>
        )}

        {items.length === 0 && (
          <div className="pt-6 text-center">
            <div className="grad glow mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl text-white"><Sparkles size={26} /></div>
            <h3 className="text-lg font-semibold">Apa yang mau dibuat?</h3>
            <p className="mx-auto mt-1 max-w-[280px] text-[13px] text-muted">
              Jelaskan diagram atau kode yang kamu butuhkan — AI akan menggambarnya langsung di kanvas.
            </p>
            <div className="mt-5 space-y-2 text-left">
              {EDITOR_STARTERS.map((s) => (
                <button key={s} onClick={() => submit(s)} className="w-full rounded-xl border border-line bg-card/50 px-3 py-2.5 text-[12.5px] text-ink/90 transition hover:border-violet/50 hover:bg-card">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {!loaded && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={14} className="animate-spin" /> Memuat percakapan…</div>}
        {items.map((it) => (it.role === 'user' ? <UserBubble key={it.id} text={it.text} images={it.images} /> : <AssistantBlock key={it.id} item={it} />))}

        {!busy && last?.role === 'assistant' && !last.error && (
          <div>
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-dim">Follow-up</div>
            <div className="flex flex-wrap gap-1.5">
              {FOLLOW_UPS.map((f) => (
                <button key={f} onClick={() => submit(f)} className="rounded-full border border-line-hi px-3 py-1 font-mono text-[11.5px] text-ink/85 transition hover:border-violet hover:text-ink">
                  + {f}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-line p-3">
        <div className="rounded-2xl border border-line bg-bg/70 p-2 transition focus-within:border-violet/70">
          {(selectedImages.length > 0 || selectedCount > 0) && (
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {selectedImages.map((n, i) => (
                <AttachChip key={n.id} imageId={n.data.imageId} name={n.data.name} over={i >= MAX_IMAGES} onRemove={() => unselect(n.id)} />
              ))}
              {selectedCount > 0 && (
                <div className="inline-flex items-center gap-1.5 rounded-md bg-violet/15 px-2 py-1 font-mono text-[10.5px] text-violet-soft">
                  {selectedCount} node terpilih jadi konteks
                </div>
              )}
            </div>
          )}
          <textarea
            ref={taRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              const files = imageFiles(e.clipboardData.files)
              if (files.length) { e.preventDefault(); attach(files) }
            }}
            onDrop={(e) => {
              const files = imageFiles(e.dataTransfer.files)
              if (files.length) { e.preventDefault(); attach(files) }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
            }}
            rows={2}
            placeholder="Minta AI mengedit kanvasmu…"
            className="max-h-40 w-full resize-none bg-transparent px-1.5 py-1 text-[14px] outline-none placeholder:text-dim"
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <input ref={attachRef} type="file" accept="image/*" multiple hidden onChange={(e) => { attach(imageFiles(e.target.files)); e.target.value = '' }} />
              <button onClick={() => attachRef.current?.click()} title="Lampirkan gambar (juga bisa Ctrl+V di sini)" className="rounded-lg p-1.5 text-muted hover:bg-card hover:text-ink"><ImagePlus size={16} /></button>
              <span className="px-1 font-mono text-[10.5px] text-dim">Enter kirim · Shift+Enter baris baru</span>
            </div>
            {busy ? (
              <button onClick={stop} title="Hentikan" className="grid h-8 w-8 place-items-center rounded-lg bg-card-hi text-ink hover:bg-line-hi"><Square size={13} fill="currentColor" /></button>
            ) : (
              <button onClick={() => submit()} disabled={!input.trim()} title="Kirim" className="grad grid h-8 w-8 place-items-center rounded-lg text-white disabled:opacity-40"><ArrowUp size={16} /></button>
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}

const Banner = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[12.5px] leading-relaxed text-amber-200">
    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
    <div>{children}</div>
  </div>
)

function UserBubble({ text, images }: { text: string; images?: string[] }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[88%] rounded-2xl rounded-tr-md border border-line-hi bg-card-hi px-3.5 py-2.5 text-[14px] leading-relaxed">
        {images?.length ? (
          <div className="mb-2 flex flex-wrap gap-1.5">{images.map((id) => <Thumb key={id} imageId={id} className="h-20 max-w-[140px] rounded-lg" />)}</div>
        ) : null}
        <div className="whitespace-pre-wrap">{text}</div>
      </div>
    </div>
  )
}

function Thumb({ imageId, className = '' }: { imageId: string; className?: string }) {
  const url = useImageUrl(imageId)
  if (!url) return <div className={`aspect-[4/3] bg-card ${className}`} />
  return <img src={url} alt="" className={`object-cover ${className}`} />
}

function AttachChip({ imageId, name, over, onRemove }: { imageId: string; name: string; over: boolean; onRemove: () => void }) {
  return (
    <div
      className={`inline-flex max-w-full items-center gap-2 rounded-lg border py-1 pl-1 pr-1.5 font-mono text-[10.5px] ${over ? 'border-line text-dim line-through' : 'border-violet/40 bg-violet/10 text-ink/90'}`}
      title={over ? `Maksimal ${MAX_IMAGES} gambar per pesan` : 'Gambar ini ikut dikirim ke AI'}
    >
      <Thumb imageId={imageId} className="h-6 w-6 rounded" />
      <span className="truncate">{name}</span>
      <Eye size={11} className="shrink-0 text-violet-soft" />
      <button onClick={onRemove} className="rounded p-0.5 text-muted hover:bg-card-hi hover:text-ink" title="Jangan kirim"><X size={11} /></button>
    </div>
  )
}

function AssistantBlock({ item }: { item: Extract<ChatItem, { role: 'assistant' }> }) {
  const [open, setOpen] = useState(false)
  const thinkingLive = !item.done && !item.text && item.tools.length === 0
  return (
    <div className="space-y-2">
      {(item.thinking || thinkingLive) && (
        <div className="rounded-xl border border-violet/25 bg-violet/[0.06]">
          <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 font-mono text-[11.5px] text-violet-soft">
            {thinkingLive ? <Loader2 size={13} className="animate-spin" /> : <Brain size={13} />}
            {thinkingLive ? 'Thinking…' : 'Thinking'}
            <ChevronDown size={13} className={`ml-auto transition ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && item.thinking && (
            <div className="max-h-56 overflow-y-auto scroll-thin whitespace-pre-wrap border-t border-violet/15 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted">{item.thinking}</div>
          )}
        </div>
      )}
      {item.tools.length > 0 && (
        <div className="space-y-1.5">
          {item.tools.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded-lg border border-line bg-card/60 px-3 py-2 font-mono text-[11.5px]">
              {t.name === 'vision' ? <Eye size={14} className="shrink-0 text-ok" /> : t.ok === null ? <Loader2 size={14} className="shrink-0 animate-spin text-violet-soft" /> : t.ok ? <CheckCircle2 size={14} className="shrink-0 text-ok" /> : <XCircle size={14} className="shrink-0 text-bad" />}
              <span className={t.ok === false ? 'text-bad' : t.ok ? 'text-ok' : 'text-ink/80'}>{t.summary}</span>
            </div>
          ))}
        </div>
      )}
      {item.text && (
        <div className="md rounded-2xl rounded-tl-md border border-line bg-card/70 px-3.5 py-2.5 text-[14px] leading-relaxed">
          <Markdown>{item.text}</Markdown>
          {!item.done && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-violet-soft align-middle" />}
        </div>
      )}
      {!item.done && !item.text && item.tools.length > 0 && item.tools.every((t) => t.ok !== null) && (
        <div className="flex items-center gap-2 px-1 font-mono text-[11.5px] text-muted"><Loader2 size={12} className="animate-spin" /> Melanjutkan…</div>
      )}
      {item.error && (
        <div className="flex gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-[12.5px] text-red-200"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{item.error}</div>
      )}
    </div>
  )
}
