import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Info, Pencil, Trash2 } from 'lucide-react'

import { pop, useDialogs, type Req } from '../lib/dialog'

/** Dipasang sekali di root aplikasi; menampilkan dialog satu per satu (antrean). */
export function DialogHost() {
  const req = useDialogs((s) => s.queue[0])
  return req ? <DialogView key={req.id} req={req} /> : null
}

function DialogView({ req }: { req: Req }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const okRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [value, setValue] = useState(req.type === 'prompt' ? req.defaultValue : '')
  const done = useRef(false)

  const finish = (ok: boolean) => {
    if (done.current) return
    done.current = true
    if (req.type === 'confirm') req.resolve(ok)
    else if (req.type === 'prompt') req.resolve(ok && value.trim() ? value.trim() : null)
    else req.resolve()
    pop()
  }

  // fokus awal + kembalikan fokus ke elemen sebelumnya saat ditutup
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    if (req.type === 'prompt') { inputRef.current?.focus(); inputRef.current?.select() }
    // aksi berbahaya: fokus awal di Batal supaya Enter tidak langsung menghapus
    else if (req.type === 'confirm' && req.danger) cancelRef.current?.focus()
    else okRef.current?.focus()
    return () => prev?.focus?.()
  }, [req])

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); finish(false) }
    if (e.key === 'Tab') {
      // jebak fokus di dalam dialog
      const els = [...(boxRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [])]
      const i = els.indexOf(document.activeElement as HTMLElement)
      const next = e.shiftKey ? (i <= 0 ? els.length - 1 : i - 1) : (i === els.length - 1 ? 0 : i + 1)
      e.preventDefault()
      els[next]?.focus()
    }
  }

  const danger = req.type === 'confirm' && req.danger
  const tone = danger || (req.type === 'alert' && req.tone === 'error') ? 'bad' : 'violet'
  const icon = req.type === 'prompt' ? <Pencil size={18} /> : danger ? <Trash2 size={18} /> : req.type === 'alert' && req.tone === 'error' ? <AlertTriangle size={18} /> : <Info size={18} />
  const disabled = req.type === 'prompt' && !value.trim()

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) finish(false) }}>
      <div
        ref={boxRef}
        role={req.type === 'prompt' ? 'dialog' : 'alertdialog'}
        aria-modal="true"
        aria-labelledby="dlg-title"
        aria-describedby={req.message ? 'dlg-msg' : undefined}
        onKeyDown={onKeyDown}
        className="w-full max-w-[420px] rounded-2xl border border-line bg-panel p-5 shadow-2xl shadow-black/60"
      >
        <div className="flex gap-3.5">
          <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${tone === 'bad' ? 'bg-bad/15 text-bad' : 'bg-violet/15 text-violet-soft'}`}>{icon}</div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id="dlg-title" className="text-[15px] font-semibold leading-snug">{req.title}</h2>
            {req.message && <div id="dlg-msg" className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{req.message}</div>}
            {req.type === 'prompt' && (
              <form onSubmit={(e) => { e.preventDefault(); if (!disabled) finish(true) }} className="mt-3">
                <label className="mb-1 block text-[12px] font-medium text-muted" htmlFor="dlg-input">{req.label}</label>
                <input
                  id="dlg-input" ref={inputRef} value={value} placeholder={req.placeholder}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-violet/70"
                />
              </form>
            )}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          {req.type !== 'alert' && (
            <button ref={cancelRef} onClick={() => finish(false)} className="rounded-lg border border-line px-3.5 py-1.5 text-[13px] font-medium hover:bg-card focus-visible:outline-2 focus-visible:outline-violet-soft">
              {req.cancelLabel}
            </button>
          )}
          <button
            ref={okRef} disabled={disabled} onClick={() => finish(true)}
            className={`rounded-lg px-3.5 py-1.5 text-[13px] font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${tone === 'bad' ? 'bg-bad/90 hover:bg-bad focus-visible:outline-bad' : 'bg-violet hover:bg-[#6d28d9] focus-visible:outline-violet-soft'}`}
          >
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
