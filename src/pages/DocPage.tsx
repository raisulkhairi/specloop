import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TableKit } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import type { Node as PMNode } from '@tiptap/pm/model'
import { ChevronLeft } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { Logo } from '../components/Logo'
import { folderPath } from '../lib/folders'
import { markdownToHtml } from '../lib/docMarkdown'
import { cleanPastedHtml } from '../lib/pasteClean'
import type { EmbedRef } from '../lib/embed'
import { EmbedPicker } from '../components/EmbedPicker'
import { CanvasEmbed } from '../components/doc/CanvasEmbedNode'
import { DEFAULT_FONT_SIZE, DocEditorToolbar } from '../components/doc/DocEditorToolbar'
import { TableMenu } from '../components/doc/TableMenu'

const EXTENSIONS = [
  StarterKit.configure({ link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } }),
  TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Highlight.configure({ multicolor: true }),
  TableKit.configure({ table: { resizable: true } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  CharacterCount,
  Placeholder.configure({ placeholder: 'Mulai menulis…' }),
  CanvasEmbed,
]

/** Semua embed kanvas di dokumen editor (untuk menghitung / memeriksa tautan rusak). */
function embedRefs(node: PMNode): EmbedRef[] {
  const out: EmbedRef[] = []
  node.descendants((n) => {
    if (n.type.name === 'canvasEmbed' && n.attrs.doc) out.push({ doc: n.attrs.doc, ...(n.attrs.node ? { node: n.attrs.node } : {}) })
    return n.type.name !== 'canvasEmbed'
  })
  return out
}

/** Editor dokumen tulisan (rich text, seperti dokumen biasa) di dalam folder. */
export function DocPage({ id, onHome }: { id: string; onHome: () => void }) {
  const doc = useDocStore((s) => s.docs[id])
  const folders = useDocStore((s) => s.folders)
  const [name, setName] = useState(doc?.name ?? '')
  // ikuti ganti nama dari luar (mis. Explorer)
  const [syncedName, setSyncedName] = useState(doc?.name)
  if (doc && doc.name !== syncedName) { setSyncedName(doc.name); setName(doc.name) }
  const [picker, setPicker] = useState(false)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)

  // doc lama berformat markdown dikonversi sekali ke HTML; tersimpan sebagai HTML pada edit berikutnya
  const [initial] = useState(() => (doc?.format === 'html' ? doc.content ?? '' : markdownToHtml(doc?.content ?? '')))
  const latest = useRef<string | null>(null)

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: initial,
    // fokus ke isi dokumen, kecuali user sedang mengetik di input lain (mis. ganti nama di Explorer)
    autofocus: document.activeElement instanceof HTMLInputElement ? false : 'start',
    editorProps: {
      attributes: { class: 'doc-editor md', 'aria-label': 'Isi dokumen' },
      // tempel dari Google Docs/Word: buang warna hitam/putih, latar, font & ukuran pt bawaan (Ctrl+Shift+V = tanpa format, bawaan ProseMirror)
      transformPastedHTML: cleanPastedHtml,
    },
    onUpdate: ({ editor: e }) => { latest.current = e.isEmpty ? '' : e.getHTML() },
  })

  const info = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? { words: e.storage.characterCount.words() as number, embeds: embedRefs(e.state.doc) } : null),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  })

  // autosave (debounce) + simpan saat halaman ditutup
  useEffect(() => {
    if (!editor) return
    let t: ReturnType<typeof setTimeout> | undefined
    const save = () => {
      const html = latest.current
      const d = useDocStore.getState().docs[id]
      if (html !== null && d && (d.content !== html || d.format !== 'html')) useDocStore.getState().updateTextDoc(id, html)
    }
    const onUpdate = () => { clearTimeout(t); t = setTimeout(save, 300) }
    editor.on('update', onUpdate)
    return () => { editor.off('update', onUpdate); clearTimeout(t); save() }
  }, [editor, id])

  if (!doc) return null
  const path = folderPath(folders, doc.folderId ?? null)
  const commitName = () => {
    const n = name.trim()
    if (n && n !== doc.name) useDocStore.getState().renameDoc(id, n)
    else setName(doc.name)
  }
  const insertEmbed = (ref: EmbedRef) => { setPicker(false); editor?.chain().focus().insertCanvasEmbed(ref).run() }
  const embeds = info?.embeds ?? []
  const st = useDocStore.getState()
  const broken = embeds.filter((r) => { const d = st.docs[r.doc]; const ns = d && (st.currentId === d.id ? st.nodes : d.nodes); return !d || (r.node ? !ns?.some((n) => n.id === r.node) : false) }).length

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-4">
        <button onClick={onHome} title="Kembali ke Home" className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-card hover:text-ink">
          <ChevronLeft size={16} /> <Logo size={24} />
        </button>
        <div className="min-w-0">
          {path.length > 0 && <div className="truncate font-mono text-[11px] text-dim">{path.map((f) => f.name).join(' / ')}</div>}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setName(doc.name); e.currentTarget.blur() } }}
            aria-label="Judul dokumen"
            className="w-[min(420px,50vw)] truncate rounded bg-transparent text-[15px] font-semibold outline-none focus:bg-card"
          />
        </div>
      </header>

      {editor && <DocEditorToolbar editor={editor} onEmbed={() => setPicker(true)} />}

      {/* klik area kosong di sekitar halaman → kursor ke akhir dokumen */}
      <div ref={setScroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-bg px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); editor?.commands.focus('end') } }}>
        <div className="mx-auto my-8 max-w-[820px] rounded-xl border border-line bg-surface px-8 py-10 leading-relaxed shadow-lg sm:px-14" style={{ fontSize: DEFAULT_FONT_SIZE }}>
          <EditorContent editor={editor} />
          {editor && <TableMenu editor={editor} scrollTarget={scroller} />}
        </div>
      </div>
      <footer className="flex h-7 shrink-0 items-center border-t border-line bg-panel px-4 font-mono text-[11px] text-dim">
        {info?.words ?? 0} kata{embeds.length > 0 && <> · {embeds.length} embed{broken > 0 && <span className="text-bad"> ({broken} rusak)</span>}</>} · tersimpan otomatis
      </footer>
      {picker && doc.projectId && <EmbedPicker projectId={doc.projectId} onPick={insertEmbed} onClose={() => { setPicker(false); editor?.commands.focus() }} />}
    </div>
  )
}
