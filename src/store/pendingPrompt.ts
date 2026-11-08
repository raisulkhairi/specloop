import { create } from 'zustand'

/** Prompt dari kotak chat Home yang menunggu dikirim setelah Editor terbuka (tidak dipersist). */
type Pending = { docId: string; text: string; files: File[] }
export const usePendingPrompt = create<{ pending: Pending | null }>(() => ({ pending: null }))

export const setPendingPrompt = (p: Pending) => usePendingPrompt.setState({ pending: p })

/** Ambil sekali — memastikan prompt tidak terkirim dua kali. */
export function takePendingPrompt(docId: string): Pending | null {
  const p = usePendingPrompt.getState().pending
  if (!p || p.docId !== docId) return null
  usePendingPrompt.setState({ pending: null })
  return p
}
