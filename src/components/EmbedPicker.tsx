import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Blocks, LayoutTemplate, PenTool, Search, X } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { folderPath } from '../lib/folders'
import { canvasNodes, embeddable, type EmbedRef } from '../lib/embed'
import { DocEmbed } from './DocEmbed'

type Props = { projectId: string; onPick: (ref: EmbedRef) => void; onClose: () => void }
const WHOLE = '__whole__'

/** Dialog memilih elemen kanvas (file Editor di project yang sama) untuk di-embed di Doc. */
export function EmbedPicker({ projectId, onPick, onClose }: Props) {
  const docs = useDocStore((s) => s.docs)
  const folders = useDocStore((s) => s.folders)
  const currentId = useDocStore((s) => s.currentId)
  const currentNodes = useDocStore((s) => s.nodes)
  const canvases = useMemo(
    () => Object.values(docs).filter((d) => d.projectId === projectId && (d.kind ?? 'canvas') === 'canvas').sort((a, b) => b.updatedAt - a.updatedAt),
    [docs, projectId],
  )
  const [docId, setDocId] = useState(() => canvases.find((d) => d.nodes.some((n) => n.type === 'api'))?.id ?? canvases[0]?.id ?? null)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const items = useMemo(() => {
    const all = embeddable(canvasNodes(docId ? docs[docId] : undefined, { id: currentId, nodes: currentNodes }))
    const s = q.trim().toLowerCase()
    return s ? all.filter((i) => `${i.label} ${i.type}`.toLowerCase().includes(s)) : all
  }, [docId, docs, currentId, currentNodes, q])
  // pilihan default: elemen pertama (biasanya API contract)
  const sel = picked && (picked === WHOLE || items.some((i) => i.node.id === picked)) ? picked : items[0]?.node.id ?? (docId ? WHOLE : null)
  const ref: EmbedRef | null = docId && sel ? (sel === WHOLE ? { doc: docId } : { doc: docId, node: sel }) : null
  const insert = () => { if (ref) onPick(ref) }

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    searchRef.current?.focus()
    return () => prev?.focus?.()
  }, [])
  const keys = useRef({ insert, onClose })
  useEffect(() => { keys.current = { insert, onClose } })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); keys.current.onClose() }
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); keys.current.insert() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const rowCls = (on: boolean) => `flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] ${on ? 'bg-violet/20 text-ink' : 'text-ink/85 hover:bg-card-hi'}`

  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="embed-title" className="flex h-[min(680px,90vh)] w-full max-w-[1040px] flex-col rounded-2xl border border-line bg-panel shadow-2xl shadow-black/60">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-violet/15 text-violet-soft"><Blocks size={16} /></div>
          <div className="flex-1">
            <h2 id="embed-title" className="text-[15px] font-semibold">Sisipkan elemen dari Editor</h2>
            <p className="text-[12px] text-muted">Embed selalu menampilkan versi terbaru — ubah di Editor, Doc ikut berubah.</p>
          </div>
          <button onClick={onClose} aria-label="Tutup" className="rounded-md p-1.5 text-muted hover:bg-card-hi hover:text-ink"><X size={16} /></button>
        </header>

        {canvases.length === 0 ? (
          <div className="grid flex-1 place-items-center p-8 text-center text-muted">
            <div><PenTool className="mx-auto mb-2 opacity-60" /><p>Belum ada file Editor di project ini.</p><p className="text-[12.5px] text-dim">Buat file Editor, tambahkan elemen (mis. API Contract), lalu kembali ke sini.</p></div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <nav aria-label="File Editor" className="w-[210px] shrink-0 overflow-y-auto border-r border-line p-2 scroll-thin">
              <h3 className="px-2 pb-1.5 pt-1 font-mono text-[10.5px] uppercase tracking-widest text-dim">File Editor</h3>
              {canvases.map((d) => {
                const path = folderPath(folders, d.folderId ?? null).map((f) => f.name).join(' / ')
                return (
                  <button key={d.id} onClick={() => { setDocId(d.id); setPicked(null) }} aria-current={d.id === docId} className={rowCls(d.id === docId)}>
                    <PenTool size={13} className="shrink-0 text-violet-soft" />
                    <span className="min-w-0"><span className="block truncate">{d.name}</span>{path && <span className="block truncate font-mono text-[10.5px] text-dim">{path}</span>}</span>
                  </button>
                )
              })}
            </nav>
            <div className="flex w-[290px] shrink-0 flex-col border-r border-line">
              <label className="m-2 flex items-center gap-2 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-muted focus-within:border-violet/70">
                <Search size={13} />
                <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari elemen…" aria-label="Cari elemen" className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-dim" />
              </label>
              <div role="listbox" aria-label="Elemen" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 scroll-thin">
                {!q && (
                  <button role="option" aria-selected={sel === WHOLE} onClick={() => setPicked(WHOLE)} onDoubleClick={() => onPick({ doc: docId! })} className={rowCls(sel === WHOLE)}>
                    <LayoutTemplate size={13} className="shrink-0 text-muted" /><span className="flex-1 truncate">Seluruh kanvas</span>
                  </button>
                )}
                {items.map((i) => (
                  <button key={i.node.id} role="option" aria-selected={sel === i.node.id} onClick={() => setPicked(i.node.id)} onDoubleClick={() => onPick({ doc: docId!, node: i.node.id })} className={rowCls(sel === i.node.id)}>
                    <span className="min-w-0 flex-1 truncate">{i.label}</span>
                    <span className="shrink-0 rounded bg-white/[0.06] px-1.5 font-mono text-[10px] text-muted">{i.type}</span>
                  </button>
                ))}
                {!items.length && q && <p className="px-2.5 py-3 text-[12.5px] text-dim">Tidak ada elemen yang cocok.</p>}
              </div>
            </div>
            <section aria-label="Pratinjau" className="min-w-0 flex-1 overflow-auto bg-bg/50 p-4 scroll-thin">
              {ref ? <DocEmbed key={`${ref.doc}/${ref.node ?? ''}`} embed={ref} framed={false} /> : <p className="text-dim">Pilih elemen.</p>}
            </section>
          </div>
        )}

        <footer className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
          <span className="text-[11.5px] text-dim">Enter untuk menyisipkan · double-click elemen</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg border border-line px-3.5 py-1.5 text-[13px] font-medium hover:bg-card">Batal</button>
            <button onClick={insert} disabled={!ref} className="rounded-lg bg-violet px-3.5 py-1.5 text-[13px] font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-40">Sisipkan</button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
