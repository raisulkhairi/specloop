import { create } from 'zustand'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'

type Kind = 'info' | 'error' | 'success'
type T = { id: number; msg: string; kind: Kind }
const useToasts = create<{ list: T[] }>(() => ({ list: [] }))

let n = 0
export function toast(msg: string, kind: Kind = 'info') {
  const id = ++n
  useToasts.setState((s) => ({ list: [...s.list, { id, msg, kind }] }))
  setTimeout(() => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) })), kind === 'error' ? 5000 : 2800)
}

export function Toaster() {
  const list = useToasts((s) => s.list)
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] shadow-2xl shadow-black/60 backdrop-blur ${
            t.kind === 'error' ? 'border-bad/40 bg-[#2a1418]/95 text-red-200' : t.kind === 'success' ? 'border-ok/40 bg-[#0f2420]/95 text-emerald-200' : 'border-line bg-card/95 text-ink'
          }`}
        >
          {t.kind === 'error' ? <AlertTriangle size={15} /> : t.kind === 'success' ? <CheckCircle2 size={15} /> : <Info size={15} />}
          {t.msg}
        </div>
      ))}
    </div>
  )
}
