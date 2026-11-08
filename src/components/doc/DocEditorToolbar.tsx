import { useEditorState, type Editor } from '@tiptap/react'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Blocks, Bold, Code, Highlighter, Italic, Link2, List, ListChecks,
  ListOrdered, Minus, Plus, Quote, Redo2, RemoveFormatting, SquareCode, Strikethrough, Table, Underline, Undo2,
} from 'lucide-react'
import { promptDialog } from '../../lib/dialog'

export const DEFAULT_FONT_SIZE = 15
const FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 36, 48]
const FONTS = [
  { label: 'Sans', value: '' },
  { label: 'Serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Mono', value: 'var(--font-mono)' },
]
const BLOCKS = [
  { label: 'Teks biasa', value: 'p' },
  { label: 'Judul 1', value: 'h1' },
  { label: 'Judul 2', value: 'h2' },
  { label: 'Judul 3', value: 'h3' },
]

const px = (v: unknown) => (typeof v === 'string' && v.endsWith('px') ? Number.parseFloat(v) : null)

export function Btn({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled}
      // jangan ambil fokus dari editor supaya seleksi tidak hilang
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${active ? 'bg-violet/25 text-violet-soft' : 'text-muted hover:bg-card hover:text-ink'}`}
    >{children}</button>
  )
}
export const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" />
const selectCls = 'h-8 shrink-0 rounded-md border border-line bg-bg px-2 text-[12.5px] text-ink outline-none hover:border-line-hi focus:border-violet'

function ColorBtn({ label, value, onChange, children }: { label: string; value: string; onChange: (c: string) => void; children: React.ReactNode }) {
  return (
    <label title={label} className="relative flex h-8 w-8 shrink-0 cursor-pointer flex-col items-center justify-center rounded-md text-muted hover:bg-card hover:text-ink">
      {children}
      <span className="mt-0.5 h-[3px] w-4 rounded-full" style={{ background: value }} />
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
    </label>
  )
}

export function DocEditorToolbar({ editor, onEmbed }: { editor: Editor; onEmbed: () => void }) {
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const ts = e.getAttributes('textStyle')
      return {
        bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'), code: e.isActive('code'),
        link: e.isActive('link'), bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'),
        quote: e.isActive('blockquote'), codeBlock: e.isActive('codeBlock'), table: e.isActive('table'),
        block: e.isActive('heading', { level: 1 }) ? 'h1' : e.isActive('heading', { level: 2 }) ? 'h2' : e.isActive('heading', { level: 3 }) ? 'h3' : 'p',
        align: (['center', 'right', 'justify'] as const).find((a) => e.isActive({ textAlign: a })) ?? 'left',
        fontSize: px(ts.fontSize), fontFamily: (ts.fontFamily as string | undefined) ?? '',
        color: (ts.color as string | undefined) ?? '#dfe2f1', highlight: (e.getAttributes('highlight').color as string | undefined) ?? '#facc15',
        canUndo: e.can().undo(), canRedo: e.can().redo(),
      }
    },
  })
  const c = () => editor.chain().focus()
  const size = st.fontSize ?? DEFAULT_FONT_SIZE
  const setSize = (n: number) => (n === DEFAULT_FONT_SIZE ? c().unsetFontSize().run() : c().setFontSize(`${n}px`).run())
  const step = (dir: 1 | -1) => {
    const next = dir > 0 ? FONT_SIZES.find((s) => s > size) : [...FONT_SIZES].reverse().find((s) => s < size)
    if (next) setSize(next)
  }
  const setBlock = (v: string) => (v === 'p' ? c().setParagraph().run() : c().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run())
  const editLink = async () => {
    const prev = (editor.getAttributes('link').href as string | undefined) ?? ''
    const url = await promptDialog({ title: prev ? 'Ubah tautan' : 'Sisipkan tautan', label: 'URL', defaultValue: prev, placeholder: 'https://…', confirmLabel: 'Simpan' })
    if (url === null) { editor.commands.focus(); return }
    if (!url.trim()) { c().extendMarkRange('link').unsetLink().run(); return }
    const href = /^[a-z][a-z0-9+.-]*:|^\/|^#/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`
    if (editor.state.selection.empty && !prev) c().insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href } }] }).run()
    else c().extendMarkRange('link').setLink({ href }).run()
  }

  return (
    <div role="toolbar" aria-label="Format dokumen" className="flex shrink-0 flex-wrap items-center gap-0.5 gap-y-1 border-b border-line bg-panel px-3 py-1.5">
      <Btn label="Urungkan (Ctrl+Z)" disabled={!st.canUndo} onClick={() => c().undo().run()}><Undo2 size={16} /></Btn>
      <Btn label="Ulangi (Ctrl+Shift+Z)" disabled={!st.canRedo} onClick={() => c().redo().run()}><Redo2 size={16} /></Btn>
      <Sep />
      <select aria-label="Jenis paragraf" value={st.block} onChange={(e) => setBlock(e.target.value)} className={`${selectCls} w-[112px]`}>
        {BLOCKS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
      </select>
      <select aria-label="Jenis huruf" value={st.fontFamily} onChange={(e) => (e.target.value ? c().setFontFamily(e.target.value).run() : c().unsetFontFamily().run())} className={`${selectCls} ml-1 w-[78px]`}>
        {FONTS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
      </select>
      <Sep />
      <div className="flex items-center" aria-label="Ukuran huruf">
        <Btn label="Perkecil huruf" disabled={size <= FONT_SIZES[0]} onClick={() => step(-1)}><Minus size={14} /></Btn>
        <select aria-label="Ukuran huruf" value={size} onChange={(e) => setSize(Number(e.target.value))} className={`${selectCls} w-[58px] text-center`}>
          {(FONT_SIZES.includes(size) ? FONT_SIZES : [...FONT_SIZES, size].sort((a, b) => a - b)).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <Btn label="Perbesar huruf" disabled={size >= FONT_SIZES[FONT_SIZES.length - 1]} onClick={() => step(1)}><Plus size={14} /></Btn>
      </div>
      <Sep />
      <Btn label="Tebal (Ctrl+B)" active={st.bold} onClick={() => c().toggleBold().run()}><Bold size={16} /></Btn>
      <Btn label="Miring (Ctrl+I)" active={st.italic} onClick={() => c().toggleItalic().run()}><Italic size={16} /></Btn>
      <Btn label="Garis bawah (Ctrl+U)" active={st.underline} onClick={() => c().toggleUnderline().run()}><Underline size={16} /></Btn>
      <Btn label="Coret (Ctrl+Shift+S)" active={st.strike} onClick={() => c().toggleStrike().run()}><Strikethrough size={16} /></Btn>
      <ColorBtn label="Warna teks" value={st.color} onChange={(v) => c().setColor(v).run()}><Baseline size={15} /></ColorBtn>
      <ColorBtn label="Warna sorotan" value={st.highlight} onChange={(v) => c().setHighlight({ color: v }).run()}><Highlighter size={15} /></ColorBtn>
      <Sep />
      <Btn label="Rata kiri" active={st.align === 'left'} onClick={() => c().setTextAlign('left').run()}><AlignLeft size={16} /></Btn>
      <Btn label="Rata tengah" active={st.align === 'center'} onClick={() => c().setTextAlign('center').run()}><AlignCenter size={16} /></Btn>
      <Btn label="Rata kanan" active={st.align === 'right'} onClick={() => c().setTextAlign('right').run()}><AlignRight size={16} /></Btn>
      <Btn label="Rata kanan-kiri" active={st.align === 'justify'} onClick={() => c().setTextAlign('justify').run()}><AlignJustify size={16} /></Btn>
      <Sep />
      <Btn label="Daftar poin" active={st.bullet} onClick={() => c().toggleBulletList().run()}><List size={16} /></Btn>
      <Btn label="Daftar bernomor" active={st.ordered} onClick={() => c().toggleOrderedList().run()}><ListOrdered size={16} /></Btn>
      <Btn label="Daftar tugas" active={st.task} onClick={() => c().toggleTaskList().run()}><ListChecks size={16} /></Btn>
      <Sep />
      <Btn label="Tautan" active={st.link} onClick={editLink}><Link2 size={16} /></Btn>
      <Btn label="Kutipan" active={st.quote} onClick={() => c().toggleBlockquote().run()}><Quote size={16} /></Btn>
      <Btn label="Kode sebaris" active={st.code} onClick={() => c().toggleCode().run()}><Code size={16} /></Btn>
      <Btn label="Blok kode" active={st.codeBlock} onClick={() => c().toggleCodeBlock().run()}><SquareCode size={16} /></Btn>
      <Btn label="Tabel" active={st.table} onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table size={16} /></Btn>
      <Btn label="Garis pemisah" onClick={() => c().setHorizontalRule().run()}><span className="text-[15px] leading-none">―</span></Btn>
      <Btn label="Hapus format" onClick={() => c().unsetAllMarks().unsetTextAlign().run()}><RemoveFormatting size={16} /></Btn>
      <Sep />
      <button
        type="button" onMouseDown={(e) => e.preventDefault()} onClick={onEmbed}
        title="Sisipkan elemen dari Editor (API contract, ERD, struktur folder, diagram…) — selalu ikut versi terbaru"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-violet/40 bg-violet/10 px-2.5 text-[12.5px] font-medium text-violet-soft hover:bg-violet/20"
      ><Blocks size={15} />Embed</button>
    </div>
  )
}
