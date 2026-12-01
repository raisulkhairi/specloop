import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TableKit } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import type { Node as PMNode } from '@tiptap/pm/model'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { keepUnsaved, toastOffline, useDocStore } from '../store/useDocStore'
import { onFileEvent, registerDirty, registerFlush, useFiles } from '../store/useFiles'
import { reportConflict, useConflict } from '../store/useConflict'
import { Logo } from '../components/Logo'
import { moveItem } from '../components/ProjectTree'
import { readFile, writeFile } from '../lib/api'
import { confirmDialog } from '../lib/dialog'
import { detectUnsupported, docWriteText, htmlToMarkdown, markdownToHtml, type Unsupported } from '../lib/docMarkdown'
import { decideOnExternalChange, EditTracker, externalVersion } from '../lib/sync'
import { parentOf, renamedPath, validName } from '../lib/pathTree'
import { displayName } from '../../shared/fileApi'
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
  Placeholder.configure({ placeholder: 'Start writing…' }),
  CanvasEmbed,
]

/** All canvas embeds in the editor document (to count them / check for broken links). */
function embedRefs(node: PMNode): EmbedRef[] {
  const out: EmbedRef[] = []
  node.descendants((n) => {
    if (n.type.name === 'canvasEmbed' && n.attrs.doc) out.push({ doc: n.attrs.doc, ...(n.attrs.node ? { node: n.attrs.node } : {}) })
    return n.type.name !== 'canvasEmbed'
  })
  return out
}

const WIDTH_KEY = 'specsight.docWidthPct'
const WIDTH_MIN = 40
const WIDTH_MAX = 100
const WIDTH_DEFAULT = 80
const clampWidth = (w: number) => Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(w)))

/** Page width of the Doc in % of the available area, adjustable by dragging the page edges (kept per device). */
function usePageWidth() {
  const [width, setWidth] = useState(() => {
    const n = Number(localStorage.getItem(WIDTH_KEY))
    return n ? clampWidth(n) : WIDTH_DEFAULT
  })
  const update = useCallback((w: number) => {
    const v = clampWidth(w)
    setWidth(v)
    try { localStorage.setItem(WIDTH_KEY, String(v)) } catch { /* storage unavailable: width is not remembered */ }
  }, [])
  return [width, update] as const
}

/** Drag handle on a page edge. The page stays centered, so the width changes by twice the pointer movement. */
function WidthHandle({ side, width, onChange }: { side: 'left' | 'right'; width: number; onChange: (w: number) => void }) {
  const dir = side === 'right' ? 1 : -1
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX, w0 = width
    // available area in px = current page width in px / current percentage
    const area = ((el.parentElement?.offsetWidth ?? 0) / w0) * 100
    if (!area) return
    const move = (ev: PointerEvent) => onChange(w0 + ((2 * dir * (ev.clientX - x0)) / area) * 100)
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  return (
    <div
      role="separator" aria-orientation="vertical" aria-label="Page width (drag, arrow keys, double-click to reset)"
      aria-valuemin={WIDTH_MIN} aria-valuemax={WIDTH_MAX} aria-valuenow={width} aria-valuetext={`${width}%`} tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onChange(WIDTH_DEFAULT)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        onChange(width + (e.key === 'ArrowRight' ? 1 : -1) * dir * (e.shiftKey ? 1 : 5))
      }}
      className={`group absolute inset-y-0 z-10 flex w-3 cursor-col-resize touch-none items-center justify-center outline-none ${side === 'right' ? '-right-1.5' : '-left-1.5'}`}
    >
      <div className="h-12 w-1 rounded-full bg-line transition-colors group-hover:bg-violet group-focus-visible:bg-violet group-active:bg-violet" />
    </div>
  )
}

type Loaded = { html: string; md: string; version: string; unsupported: Unsupported[] }
type SaveState = 'saved' | 'saving' | 'dirty' | 'blocked'

/** Doc = a Markdown file in `.specsight/`. Loaded first, then the editor is created with its initial content. */
export function DocPage({ path }: { path: string }) {
  const [file, setFile] = useState<Loaded | 'missing' | null>(null)
  useEffect(() => {
    let alive = true
    readFile(path).then(
      ({ content, version }) => alive && setFile({ md: content, html: markdownToHtml(content), version, unsupported: detectUnsupported(content) }),
      () => alive && setFile('missing'),
    )
    return () => { alive = false }
  }, [path])
  if (file === null) return <div className="grid h-full place-items-center"><Loader2 className="animate-spin text-muted" /></div>
  if (file === 'missing') return <Missing path={path} />
  return <DocEditor path={path} initial={file} />
}

function Missing({ path }: { path: string }) {
  return <div className="grid h-full place-items-center p-6 text-center"><div><p className="text-lg font-semibold text-ink/80">File not found</p><p className="mt-1 text-sm text-muted">{path} was deleted or moved outside Specsight.</p></div></div>
}

/** Rich-text document editor. Saved as Markdown only after it is actually edited. */
function DocEditor({ path, initial }: { path: string; initial: Loaded }) {
  const tree = useFiles((s) => s.tree)
  const canvases = useFiles((s) => s.canvases)
  const [picker, setPicker] = useState(false)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const [unsupported, setUnsupported] = useState(initial.unsupported)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [pageWidth, setPageWidth] = usePageWidth()
  const [missing, setMissing] = useState(false)
  // save state lives in a ref: used in async callbacks without waiting for a render
  const sync = useRef({ base: initial.version as string | null, baseline: null as string | null, edits: new EditTracker(), confirmed: false, blocked: false, closed: false, chain: Promise.resolve() })

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: initial.html,
    // focus the document body, unless the user is typing in another input (e.g. renaming in the Explorer)
    autofocus: document.activeElement instanceof HTMLInputElement ? false : 'start',
    editorProps: {
      attributes: { class: 'doc-editor md', 'aria-label': 'Document content' },
      // paste from Google Docs/Word: drop default black/white colors, backgrounds, fonts & pt sizes (Ctrl+Shift+V = paste without formatting, ProseMirror default)
      transformPastedHTML: cleanPastedHtml,
    },
  })

  const info = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? { words: e.storage.characterCount.words() as number, embeds: embedRefs(e.state.doc) } : null),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  })

  const currentMd = useCallback(() => (editor ? htmlToMarkdown(editor.isEmpty ? '' : editor.getHTML()) : ''), [editor])
  // baseline: the initial content as the editor sees it; only differences from the baseline count as edits
  useEffect(() => { if (editor && sync.current.baseline === null) sync.current.baseline = currentMd() }, [editor, currentMd])

  /** Replace the editor content with the disk version (without marking it as an edit). */
  const reload = useCallback(async () => {
    const s = sync.current
    let file: { content: string; version: string }
    try { file = await readFile(path) } catch { setMissing(true); s.base = null; return }
    setMissing(false)
    s.base = file.version; s.edits.reset(); s.blocked = false; s.confirmed = false
    setUnsupported(detectUnsupported(file.content))
    setSaveState('saved')
    if (!editor) return
    const { from, to } = editor.state.selection
    editor.commands.setContent(markdownToHtml(file.content), { emitUpdate: false })
    const max = editor.state.doc.content.size
    editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) })
    s.baseline = currentMd()
  }, [editor, path, currentMd])

  // the disk version wins; the developer's edits are kept in the conflict banner so they can be reused
  const discardLocal = useCallback((mine?: string) => reportConflict({ path, kind: 'doc', mine: mine ?? currentMd() }), [path, currentMd])

  const unsupportedRef = useRef(unsupported)
  useEffect(() => { unsupportedRef.current = unsupported }, [unsupported])

  /** `md`: content taken when the Doc closes (the editor may be gone by the time this save runs) */
  const saveNow = useCallback(async (ask = false, md?: string) => {
    const s = sync.current
    if (!s.edits.dirty || (s.blocked && !ask)) return
    const mark = s.edits.beginSave()
    const text = docWriteText(md ?? currentMd(), s.baseline ?? '')
    if (text === null) { s.edits.saved(mark); setSaveState(s.edits.dirty ? 'dirty' : 'saved'); return }
    if (unsupportedRef.current.length && !s.confirmed) {
      const ok = await confirmDialog({
        title: 'Save and remove unsupported content?',
        message: `This Doc contains ${unsupportedRef.current.length} part(s) the editor cannot display. They will be lost from the file if you save.`,
        confirmLabel: 'Save', danger: true,
      })
      if (!ok) { s.blocked = true; setSaveState('blocked'); return }
      s.confirmed = true; s.blocked = false
    }
    setSaveState('saving')
    let r: Awaited<ReturnType<typeof writeFile>>
    try { r = await writeFile(path, text, s.base) } catch (err) {
      // closed while the server is unreachable: the editor is gone, keep the edits in the conflict banner
      if (s.closed) await keepUnsaved(path, 'doc', text)
      else { toastOffline(err); setSaveState('dirty') }
      return
    }
    // keystrokes that arrive while the PUT is in flight stay unsaved → saved by the next debounce
    if (r.ok) { s.base = r.version; s.baseline = text.trimEnd(); s.edits.saved(mark); setSaveState(s.edits.dirty ? 'dirty' : 'saved'); setUnsupported([]); return }
    // after the Doc closed, the editor is gone: keep the edits that were being saved, nothing to reload
    if (s.closed) { await discardLocal(text); return }
    await discardLocal()
    await reload()
  }, [path, currentMd, discardLocal, reload])

  /** save sequentially (baseVersion depends on the previous save) */
  const save = useCallback((ask = false, md?: string) => {
    const s = sync.current
    s.chain = s.chain.then(() => saveNow(ask, md), () => saveNow(ask, md))
    return s.chain
  }, [saveNow])

  useEffect(() => () => { sync.current.closed = true }, [])

  // user edit → mark and save (debounced); also save when the Doc is closed
  useEffect(() => {
    if (!editor) return
    const timer: { id?: ReturnType<typeof setTimeout> } = {}
    const onUpdate = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => {
      // Tiptap also sends updates without content changes (e.g. when a Doc was just opened) → not an edit
      if (!transaction.docChanged) return
      sync.current.edits.edit()
      if (!sync.current.blocked) setSaveState('dirty')
      clearTimeout(timer.id)
      timer.id = setTimeout(() => void save(), 400)
    }
    editor.on('update', onUpdate)
    const unregister = registerFlush(() => { clearTimeout(timer.id); return save() })
    const unregisterDirty = registerDirty(() => sync.current.edits.dirty)
    return () => {
      editor.off('update', onUpdate); unregister(); unregisterDirty(); clearTimeout(timer.id)
      void save(false, sync.current.edits.dirty ? currentMd() : undefined)
    }
  }, [editor, save, currentMd])

  // file changes from outside (Claude, other editors)
  useEffect(() => onFileEvent((e) => {
    const diskVersion = externalVersion(e, path, useFiles.getState().tree)
    if (diskVersion === undefined) return
    void (async () => {
      await sync.current.chain
      const decision = decideOnExternalChange({ dirty: sync.current.edits.dirty, baseVersion: sync.current.base }, diskVersion)
      if (decision === 'ignore') return
      if (decision === 'reload-discard') await discardLocal()
      await reload()
    })()
  }), [path, discardLocal, reload])

  // "Use my edits" from the conflict banner → the file content was replaced, reload it into the editor
  useEffect(() => useConflict.subscribe((s, prev) => {
    if (s.restored && s.restored !== prev.restored && s.restored.path === path) void reload()
  }), [path, reload])

  const name = displayName(path)
  const [title, setTitle] = useState(name)
  const [syncedName, setSyncedName] = useState(name)
  if (name !== syncedName) { setSyncedName(name); setTitle(name) }
  const commitName = () => {
    const n = validName(title)
    if (n && n !== name) void moveItem(path, renamedPath(path, n))
    else setTitle(name)
  }
  const insertEmbed = (ref: EmbedRef) => { setPicker(false); editor?.chain().focus().insertCanvasEmbed(ref).run() }
  const embeds = info?.embeds ?? []
  const st = useDocStore.getState()
  const broken = embeds.filter((r) => {
    if (!tree.some((e) => e.path === r.doc && e.kind === 'canvas')) return true
    if (!r.node) return false
    const c = st.currentId === r.doc ? { nodes: st.nodes } : canvases[r.doc]
    return !!c && ('error' in c || !c.nodes.some((n) => n.id === r.node))
  }).length
  const folder = parentOf(path)

  if (missing) return <Missing path={path} />

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-4">
        <Logo size={24} />
        <div className="min-w-0">
          {folder && <div className="truncate font-mono text-[11px] text-dim">{folder.split('/').join(' / ')}</div>}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(name); e.currentTarget.blur() } }}
            aria-label="File name"
            className="w-[min(420px,50vw)] truncate rounded bg-transparent text-[15px] font-semibold outline-none focus:bg-card"
          />
        </div>
      </header>

      {editor && <DocEditorToolbar editor={editor} onEmbed={() => setPicker(true)} />}

      {unsupported.length > 0 && (
        <div className="flex items-start gap-2.5 border-b border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-[13px] text-amber-100" role="alert">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1">
            <p>{saveState === 'blocked' ? 'Changes not saved. ' : ''}This Doc contains content the editor does not support, and it will be lost if you save:</p>
            <ul className="mt-1 list-disc pl-5 font-mono text-[12px] text-amber-100/80">
              {unsupported.map((u, i) => <li key={i} className="truncate">line {u.line}: {u.kind} — {u.snippet}</li>)}
            </ul>
          </div>
          {saveState === 'blocked' && <button onClick={() => void save(true)} className="shrink-0 rounded-lg border border-amber-300/40 px-2.5 py-1 hover:bg-amber-400/10">Save now</button>}
        </div>
      )}

      {/* click on the empty area around the page → cursor to the end of the document */}
      <div ref={setScroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-bg px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); editor?.commands.focus('end') } }}>
        <div className="relative mx-auto my-8 rounded-xl border border-line bg-surface px-8 py-10 leading-relaxed shadow-lg sm:px-14" style={{ fontSize: DEFAULT_FONT_SIZE, width: `${pageWidth}%` }}>
          <WidthHandle side="left" width={pageWidth} onChange={setPageWidth} />
          <WidthHandle side="right" width={pageWidth} onChange={setPageWidth} />
          <EditorContent editor={editor} />
          {editor && <TableMenu editor={editor} scrollTarget={scroller} />}
        </div>
      </div>
      <footer className="flex h-7 shrink-0 items-center border-t border-line bg-panel px-4 font-mono text-[11px] text-dim">
        {info?.words ?? 0} words{embeds.length > 0 && <> · {embeds.length} embed{broken > 0 && <span className="text-bad"> ({broken} broken)</span>}</>}
        {' · '}{saveState === 'saved' ? 'saved to file' : saveState === 'saving' ? 'saving…' : saveState === 'blocked' ? <span className="text-amber-300">not saved</span> : 'unsaved'}
      </footer>
      {picker && <EmbedPicker onPick={insertEmbed} onClose={() => { setPicker(false); editor?.commands.focus() }} />}
    </div>
  )
}
