import { useEffect, useRef, useState } from 'react'
import { useDocStore } from '../store/useDocStore'

type Props = {
  value: string; onCommit: (v: string) => void; className?: string; style?: React.CSSProperties; multiline?: boolean; placeholder?: string
  /** langsung masuk mode edit saat dipasang (mis. label panah baru lewat double-click panah) */
  startEditing?: boolean
  /** dipanggil setelah selesai mengedit (simpan maupun batal) */
  onDone?: () => void
  /** atribut tambahan untuk elemen teks (mode tampil) */
  textProps?: Record<string, string>
}

/** Teks yang bisa diedit dengan double-click (gaya Canva). */
export function EditableText({ value, onCommit, className = '', style, placeholder, startEditing = false, onDone, textProps }: Props) {
  const [editing, setEditing] = useState(startEditing)
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { if (!editing) setDraft(value) }, [value, editing])
  useEffect(() => {
    if (editing && ref.current) { ref.current.focus(); ref.current.select() }
  }, [editing])

  const commit = () => {
    setEditing(false)
    if (draft !== value) { useDocStore.getState().snapshot(); onCommit(draft) }
    onDone?.()
  }

  if (editing)
    return (
      <textarea
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit() }
          if (e.key === 'Escape') { setDraft(value); setEditing(false); onDone?.() }
        }}
        rows={Math.max(1, draft.split('\n').length)}
        className={`nodrag w-full resize-none bg-transparent text-center outline-none ${className}`}
        style={style}
      />
    )
  return (
    <div {...textProps} onDoubleClick={() => setEditing(true)} className={`whitespace-pre-wrap break-words ${className}`} style={style}>
      {value || <span className="opacity-40">{placeholder ?? 'Ketik…'}</span>}
    </div>
  )
}
