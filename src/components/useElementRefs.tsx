import { useState, type RefObject } from 'react'
import { useDocStore } from '../store/useDocStore'
import { encodeMentions, mentionLabel, type Mention } from '../lib/mentions'
import { replaceElementLinks } from '../lib/elementLink'
import { toast } from './Toast'

/**
 * Canvas element references in a textarea (comment replies):
 * paste an element link ("Copy element link" in the toolbar) → shown as `@Label`, recorded (label → id);
 * `encode()` turns it into `@[Label](id)` so the element id is unambiguous.
 */
export function useElementRefs({ value, setValue, inputRef, initial = [] }: {
  value: string
  setValue: (v: string) => void
  inputRef: RefObject<HTMLTextAreaElement | null>
  /** references already in the initial text (e.g. when editing a message containing `@Label`) */
  initial?: Mention[]
}) {
  const [refs, setRefs] = useState<Mention[]>(initial)

  /** onPaste: true if any element link was converted (the default paste has been prevented) */
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): boolean => {
    const pasted = e.clipboardData.getData('text/plain')
    if (!pasted.includes('?node=')) return false
    const st = useDocStore.getState()
    const r = replaceElementLinks(pasted, st.currentId ?? '', (id) => {
      const n = st.nodes.find((x) => x.id === id)
      return n ? mentionLabel(n) : null
    })
    if (r.foreign) toast('Element links from other files cannot be referenced', 'info')
    if (!r.refs.length) return false
    e.preventDefault()
    const ta = inputRef.current
    const from = ta?.selectionStart ?? value.length, to = ta?.selectionEnd ?? from
    // separator spaces so "@Label" does not stick to the word before/after it
    const before = value.slice(0, from), after = value.slice(to)
    const ins = (before && !/\s$/.test(before) ? ' ' : '') + r.text + (!/^\s/.test(after) ? ' ' : '')
    setValue(before + ins + after)
    setRefs((m) => [...m, ...r.refs])
    const pos = before.length + ins.length
    requestAnimationFrame(() => { ta?.focus(); ta?.setSelectionRange(pos, pos) })
    return true
  }

  /** text ready to send: intact `@Label` → `@[Label](id)` */
  const encode = (text = value) => encodeMentions(text, refs)
  const reset = () => setRefs([])
  /** replace the reference list (e.g. when loading a message to edit into the input box) */
  const load = (next: Mention[]) => setRefs(next)

  return { onPaste, encode, reset, load }
}
