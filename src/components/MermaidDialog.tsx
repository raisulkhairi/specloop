import { useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useMermaidImport } from '../lib/useMermaidImport'
import { detectMermaid, MERMAID_FLOWCHART_HINT } from '../../shared/mermaid'
import { SEQUENCE_SYNTAX_HINT } from '../../shared/sequence'
import { ERD_SYNTAX_HINT, looksLikeSql } from '../../shared/erd'

const SAMPLE = `flowchart TD
  start([Start]) --> input[/Input email & password/]
  input --> valid{Valid?}
  valid -->|Yes| dash[Show dashboard]
  valid -->|No| err[Show error]
  err -.-> input
  dash --> stop([Done])`

export function MermaidDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const run = useMermaidImport()
  const kind = detectMermaid(text) ?? (looksLikeSql(text) ? 'sql' : null)

  const submit = () => {
    const e = run(text)
    if (e) setErr(e)
    else onClose()
  }

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-[640px] max-w-[92vw] rounded-2xl border border-line bg-panel p-4 shadow-2xl shadow-black/60">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Import Mermaid / SQL</h2>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-card hover:text-ink" title="Close"><X size={16} /></button>
        </div>
        <p className="mb-3 text-[12.5px] text-muted">
          Paste a <span className="font-mono text-ink/80">flowchart</span>/<span className="font-mono text-ink/80">graph</span> , <span className="font-mono text-ink/80">sequenceDiagram</span>, <span className="font-mono text-ink/80">erDiagram</span> diagram, or SQL <span className="font-mono text-ink/80">CREATE TABLE</span>. You can also press Ctrl+V directly on the canvas.
        </p>
        <textarea
          autoFocus
          value={text}
          spellCheck={false}
          placeholder={SAMPLE}
          onChange={(e) => { setText(e.target.value); setErr(null) }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit() }
            if (e.key === 'Escape') onClose()
          }}
          className="h-72 w-full resize-y rounded-lg border border-line bg-bg p-2.5 font-mono text-[12px] leading-relaxed text-ink outline-none placeholder:text-dim focus:border-violet"
        />
        <div className="mt-1.5 flex min-h-5 items-center gap-2 font-mono text-[11px]">
          {err ? <span className="text-bad">{err}</span>
            : text.trim() ? <span className={kind ? 'text-ok' : 'text-muted'}>{kind === 'flowchart' ? '✓ Flowchart detected' : kind === 'sequence' ? '✓ Sequence diagram detected' : kind === 'er' ? '✓ ERD (Mermaid) detected' : kind === 'sql' ? '✓ SQL CREATE TABLE detected' : 'Not recognized as Mermaid / SQL yet'}</span>
            : null}
        </div>
        <details className="mt-1 text-[11.5px] text-muted">
          <summary className="cursor-pointer select-none">Supported syntax</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10.5px] scroll-thin">{MERMAID_FLOWCHART_HINT}{'\n\n'}{SEQUENCE_SYNTAX_HINT}{'\n\n'}{ERD_SYNTAX_HINT}</pre>
        </details>
        <div className="mt-3 flex items-center justify-between">
          <button onClick={() => { setText(SAMPLE); setErr(null) }} className="text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">Use example</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-3 py-1.5 text-[13px] text-muted hover:bg-card hover:text-ink">Cancel</button>
            <button onClick={submit} disabled={!text.trim()} className="grad rounded-lg px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-40">Import</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
