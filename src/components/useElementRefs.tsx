import { useState, type RefObject } from 'react'
import { useDocStore } from '../store/useDocStore'
import { encodeMentions, mentionLabel, type Mention } from '../lib/mentions'
import { replaceElementLinks } from '../lib/elementLink'
import { toast } from './Toast'

/**
 * Referensi elemen kanvas di sebuah textarea (balasan komentar):
 * tempel link elemen ("Salin link elemen" di toolbar) → tampil sebagai `@Label`, dicatat (label → id);
 * `encode()` mengubahnya ke `@[Label](id)` sehingga id elemennya pasti.
 */
export function useElementRefs({ value, setValue, inputRef, initial = [] }: {
  value: string
  setValue: (v: string) => void
  inputRef: RefObject<HTMLTextAreaElement | null>
  /** referensi yang sudah ada di teks awal (mis. saat mengedit pesan berisi `@Label`) */
  initial?: Mention[]
}) {
  const [refs, setRefs] = useState<Mention[]>(initial)

  /** onPaste: true bila ada link elemen yang diubah (paste bawaan sudah dicegah) */
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): boolean => {
    const pasted = e.clipboardData.getData('text/plain')
    if (!pasted.includes('?node=')) return false
    const st = useDocStore.getState()
    const r = replaceElementLinks(pasted, st.currentId ?? '', (id) => {
      const n = st.nodes.find((x) => x.id === id)
      return n ? mentionLabel(n) : null
    })
    if (r.foreign) toast('Link elemen dari file lain tidak bisa dirujuk', 'info')
    if (!r.refs.length) return false
    e.preventDefault()
    const ta = inputRef.current
    const from = ta?.selectionStart ?? value.length, to = ta?.selectionEnd ?? from
    // spasi pemisah supaya "@Label" tidak menempel ke kata sebelum/sesudahnya
    const before = value.slice(0, from), after = value.slice(to)
    const ins = (before && !/\s$/.test(before) ? ' ' : '') + r.text + (!/^\s/.test(after) ? ' ' : '')
    setValue(before + ins + after)
    setRefs((m) => [...m, ...r.refs])
    const pos = before.length + ins.length
    requestAnimationFrame(() => { ta?.focus(); ta?.setSelectionRange(pos, pos) })
    return true
  }

  /** teks siap kirim: `@Label` yang masih utuh → `@[Label](id)` */
  const encode = (text = value) => encodeMentions(text, refs)
  const reset = () => setRefs([])
  /** ganti daftar referensi (mis. memuat pesan yang akan diedit ke kotak input) */
  const load = (next: Mention[]) => setRefs(next)

  return { onPaste, encode, reset, load }
}
