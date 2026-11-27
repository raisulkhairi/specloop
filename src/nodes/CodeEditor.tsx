import { useEffect, useState } from 'react'
import CodeMirror, { EditorView, type Extension } from '@uiw/react-codemirror'
import { loadLang } from '../lib/codeLang'
import { tokyoNight } from '@uiw/codemirror-theme-tokyo-night'
import type { Lang } from '../types'

const BASIC = { foldGutter: false, highlightActiveLine: false, autocompletion: false }

type Props = { value: string; language: Lang; onChange: (v: string) => void }

export default function CodeEditor({ value, language, onChange }: Props) {
  const [ext, setExt] = useState<{ lang: Lang; ext: Extension } | null>(null)
  useEffect(() => {
    let alive = true
    loadLang(language).then((e) => { if (alive) setExt({ lang: language, ext: e }) })
    return () => { alive = false }
  }, [language])

  return (
    <CodeMirror
      value={value}
      theme={tokyoNight}
      // baris lebih panjang dari lebar code block turun ke bawah (tanpa scroll horizontal)
      extensions={ext ? [ext.ext, EditorView.lineWrapping] : [EditorView.lineWrapping]}
      basicSetup={BASIC}
      onChange={onChange}
      onKeyDown={(e) => e.stopPropagation()}
    />
  )
}
