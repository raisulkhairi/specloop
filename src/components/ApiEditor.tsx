import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Plus, Trash2, Wand2, Webhook, X } from 'lucide-react'
import type { ApiData, HttpMethod } from '../types'
import { HTTP_METHODS, isValidJson, makeResponse, METHOD_COLOR, prettyJson, QUICK_STATUSES, statusColor, statusText } from '../lib/apiContract'

type Props = { data: ApiData; onSave: (d: Partial<ApiData>) => void; onClose: () => void }

const input = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-[13px] text-ink outline-none placeholder:text-dim focus:border-violet/70'
const mono = `${input} font-mono text-[12.5px] leading-[1.55]`
const rowsFor = (s: string, min = 3, max = 14) => Math.min(max, Math.max(min, s.split('\n').length + 1))

/** Form edit API contract (dialog custom). Esc = batal, Ctrl+Enter = simpan. */
export function ApiEditor({ data, onSave, onClose }: Props) {
  const [d, setD] = useState(() => structuredClone(data))
  const boxRef = useRef<HTMLDivElement>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<ApiData>) => setD((x) => ({ ...x, ...patch }))
  const setRes = (id: string, patch: Partial<ApiData['responses'][number]>) => set({ responses: d.responses.map((r) => (r.id === id ? { ...r, ...patch } : r)) })

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    urlRef.current?.focus()
    return () => prev?.focus?.()
  }, [])

  const save = () => onSave({ ...d, title: d.title.trim(), url: d.url.trim(), responses: [...d.responses].sort((a, b) => a.status - b.status) })
  const used = new Set(d.responses.map((r) => r.status))
  const [focusRes, setFocusRes] = useState<string | null>(null)
  const addResponse = (status: number) => { const res = makeResponse(status); set({ responses: [...d.responses, res] }); setFocusRes(res.id) }
  // tombol status yang diklik hilang dari daftar → pindahkan fokus ke body response baru
  useEffect(() => {
    if (focusRes) boxRef.current?.querySelector<HTMLTextAreaElement>(`[data-res="${focusRes}"]`)?.focus()
  }, [focusRes])

  // Esc / Ctrl+Enter berlaku walau fokus sedang di luar dialog; shortcut kanvas tidak ikut terpicu
  const keys = useRef({ save, onClose })
  useEffect(() => { keys.current = { save, onClose } })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); keys.current.onClose() }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); keys.current.save() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Tab' && !(e.target instanceof HTMLTextAreaElement)) {
      // fokus tetap di dalam dialog
      const els = [...(boxRef.current?.querySelectorAll<HTMLElement>('input, select, textarea, button:not(:disabled)') ?? [])]
      const i = els.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && i === 0) { e.preventDefault(); els.at(-1)?.focus() }
      if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0]?.focus() }
    }
  }
  /** Tab di textarea menyisipkan 2 spasi (undo tetap jalan). */
  const indentTab = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '  ') }
  }

  return createPortal(
    <div className="nodrag nopan nowheel fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }} onKeyDown={onKeyDown}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="api-ed-title" className="flex max-h-[92vh] w-full max-w-[760px] flex-col rounded-2xl border border-line bg-panel shadow-2xl shadow-black/60">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-violet/15 text-violet-soft"><Webhook size={16} /></div>
          <h2 id="api-ed-title" className="flex-1 text-[15px] font-semibold">Edit API contract</h2>
          <button onClick={onClose} aria-label="Tutup" className="rounded-md p-1.5 text-muted hover:bg-card-hi hover:text-ink"><X size={16} /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 scroll-thin">
          <Field label="Nama endpoint">
            <input aria-label="Nama endpoint" className={input} value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Buat user baru" />
          </Field>

          <Field label="Request">
            <div className="flex gap-2">
              <select
                aria-label="HTTP method" value={d.method} onChange={(e) => set({ method: e.target.value as HttpMethod })}
                className="w-[112px] shrink-0 cursor-pointer rounded-lg border border-line bg-bg px-2 font-mono text-[13px] font-bold outline-none focus:border-violet/70"
                style={{ color: METHOD_COLOR[d.method] }}
              >
                {HTTP_METHODS.map((m) => <option key={m} value={m} style={{ color: METHOD_COLOR[m] }}>{m}</option>)}
              </select>
              <input ref={urlRef} aria-label="URL" className={`${mono} flex-1`} value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="/api/v1/users/{id}" />
            </div>
            <p className="mt-1 text-[11.5px] text-dim">Parameter path ditulis <code className="text-[#e0af68]">{'{id}'}</code> atau <code className="text-[#e0af68]">:id</code>.</p>
          </Field>

          <Field label="Deskripsi" hint="opsional">
            <textarea aria-label="Deskripsi" className={input} rows={rowsFor(d.description, 2, 6)} value={d.description} onChange={(e) => set({ description: e.target.value })} placeholder="Membuat user baru. Hanya untuk admin." />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Headers" hint="Key: value  # catatan">
              <textarea aria-label="Headers" className={mono} rows={rowsFor(d.headers, 3, 8)} value={d.headers} onKeyDown={indentTab} onChange={(e) => set({ headers: e.target.value })} placeholder={'Authorization: Bearer <token>\nContent-Type: application/json'} spellCheck={false} />
            </Field>
            <Field label="Query params" hint="key: value  # catatan">
              <textarea aria-label="Query params" className={mono} rows={rowsFor(d.query, 3, 8)} value={d.query} onKeyDown={indentTab} onChange={(e) => set({ query: e.target.value })} placeholder={'page: 1  # mulai dari 1\nlimit: 20'} spellCheck={false} />
            </Field>
          </div>

          <Field label="Request body" hint="JSON" extra={<JsonTools value={d.body} onFormat={(v) => set({ body: v })} />}>
            <textarea aria-label="Request body" className={mono} rows={rowsFor(d.body, 4)} value={d.body} onKeyDown={indentTab} onChange={(e) => set({ body: e.target.value })} placeholder={d.method === 'GET' ? 'Biasanya kosong untuk GET' : '{\n  "name": "Budi"\n}'} spellCheck={false} />
          </Field>

          <section>
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-[12px] font-medium text-muted">Responses</h3>
              <span className="text-[11px] text-dim">{d.responses.length}</span>
            </div>
            <div className="space-y-3">
              {d.responses.map((r) => {
                const c = statusColor(r.status)
                return (
                  <div key={r.id} className="rounded-xl border border-line bg-card/40 p-3" style={{ borderLeft: `3px solid ${c}` }}>
                    <div className="mb-2 flex items-center gap-2">
                      <input
                        aria-label="Status code" type="number" min={100} max={599} value={r.status}
                        onChange={(e) => {
                          const status = Number(e.target.value)
                          // deskripsi bawaan ikut berganti bila belum diubah pengguna
                          setRes(r.id, { status, ...(r.description === statusText(r.status) ? { description: statusText(status) } : {}) })
                        }}
                        className="w-[76px] rounded-lg border border-line bg-bg px-2 py-1.5 font-mono text-[13px] font-bold outline-none focus:border-violet/70"
                        style={{ color: c }}
                      />
                      <input aria-label="Deskripsi response" className={`${input} py-1.5`} value={r.description} onChange={(e) => setRes(r.id, { description: e.target.value })} placeholder="OK" />
                      <JsonTools value={r.body} onFormat={(v) => setRes(r.id, { body: v })} />
                      <button onClick={() => set({ responses: d.responses.filter((x) => x.id !== r.id) })} title="Hapus response" aria-label={`Hapus response ${r.status}`} className="shrink-0 rounded-md p-1.5 text-muted hover:bg-bad/15 hover:text-bad"><Trash2 size={14} /></button>
                    </div>
                    <textarea data-res={r.id} aria-label={`Body response ${r.status}`} className={mono} rows={rowsFor(r.body, 3, 12)} value={r.body} onKeyDown={indentTab} onChange={(e) => setRes(r.id, { body: e.target.value })} placeholder="Body kosong" spellCheck={false} />
                  </div>
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11.5px] text-dim">Tambah:</span>
              {QUICK_STATUSES.filter((s) => !used.has(s)).map((s) => (
                <button key={s} onClick={() => addResponse(s)} title={statusText(s)} className="flex items-center gap-1 rounded-md border border-line px-2 py-1 font-mono text-[11.5px] hover:bg-card-hi" style={{ color: statusColor(s) }}>
                  <Plus size={11} />{s}
                </button>
              ))}
            </div>
          </section>
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
          <span className="text-[11.5px] text-dim">Ctrl+Enter untuk menyimpan</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg border border-line px-3.5 py-1.5 text-[13px] font-medium hover:bg-card">Batal</button>
            <button onClick={save} className="rounded-lg bg-violet px-3.5 py-1.5 text-[13px] font-semibold text-white hover:bg-[#6d28d9]">Simpan</button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

function Field({ label, hint, extra, children }: { label: string; hint?: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-[12px] font-medium text-muted">{label}</span>
        {hint && <span className="font-mono text-[11px] text-dim">{hint}</span>}
        <span className="flex-1" />
        {extra}
      </div>
      {children}
    </div>
  )
}

/** Peringatan JSON tidak valid + tombol rapikan. */
function JsonTools({ value, onFormat }: { value: string; onFormat: (v: string) => void }) {
  const valid = isValidJson(value)
  return (
    <span className="flex shrink-0 items-center gap-2">
      {!valid && <span className="flex items-center gap-1 text-[11px] text-[#f59e0b]"><AlertTriangle size={12} />JSON tidak valid</span>}
      <button
        type="button" disabled={!valid || !value.trim()} onClick={(e) => { e.preventDefault(); onFormat(prettyJson(value)) }}
        title="Rapikan JSON" className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted hover:bg-card-hi hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
      ><Wand2 size={12} />Rapikan</button>
    </span>
  )
}
