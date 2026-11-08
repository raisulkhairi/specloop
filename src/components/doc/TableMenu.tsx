import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, PanelLeft, PanelTop,
  TableCellsMerge, TableCellsSplit, Trash2,
} from 'lucide-react'
import { Btn, Sep } from './DocEditorToolbar'

/** Elemen tabel (pembungkus resize bila ada) tempat kursor berada. */
function tableElement(editor: Editor): HTMLElement | null {
  const { view, state } = editor
  const dom = view.domAtPos(state.selection.from).node
  const el = dom instanceof HTMLElement ? dom : dom.parentElement
  return (el?.closest('.tableWrapper') ?? el?.closest('table')) as HTMLElement | null
}

/** Teks kecil sebagai ikon (mis. "−Baris"). */
const Tag = ({ children }: { children: React.ReactNode }) => <span className="text-[10.5px] font-semibold leading-none">{children}</span>

/** Menu kontekstual yang muncul di atas tabel saat kursor berada di dalamnya. */
export function TableMenu({ editor, scrollTarget }: { editor: Editor; scrollTarget?: HTMLElement | null }) {
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      merge: e.can().mergeCells(), split: e.can().splitCell(),
    }),
  })
  const c = () => editor.chain().focus()

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableMenu"
      shouldShow={({ editor: e }) => e.isEditable && e.isActive('table')}
      getReferencedVirtualElement={() => {
        const el = tableElement(editor)
        return el ? { getBoundingClientRect: () => el.getBoundingClientRect() } : null
      }}
      options={{ placement: 'top-start', offset: 8, flip: true, shift: { padding: 8 }, scrollTarget: scrollTarget ?? undefined }}
      role="toolbar" aria-label="Kontrol tabel"
      className="z-30 flex items-center gap-0.5 rounded-lg border border-line bg-panel p-1 shadow-xl"
    >
      <Btn label="Tambah baris di atas" onClick={() => c().addRowBefore().run()}><BetweenHorizontalStart size={16} /></Btn>
      <Btn label="Tambah baris di bawah" onClick={() => c().addRowAfter().run()}><BetweenHorizontalEnd size={16} /></Btn>
      <Btn label="Hapus baris" onClick={() => c().deleteRow().run()}><Tag>−Brs</Tag></Btn>
      <Sep />
      <Btn label="Tambah kolom di kiri" onClick={() => c().addColumnBefore().run()}><BetweenVerticalStart size={16} /></Btn>
      <Btn label="Tambah kolom di kanan" onClick={() => c().addColumnAfter().run()}><BetweenVerticalEnd size={16} /></Btn>
      <Btn label="Hapus kolom" onClick={() => c().deleteColumn().run()}><Tag>−Kol</Tag></Btn>
      <Sep />
      <Btn label="Gabung sel (seleksi beberapa sel dulu)" disabled={!st.merge} onClick={() => c().mergeCells().run()}><TableCellsMerge size={16} /></Btn>
      <Btn label="Pisah sel" disabled={!st.split} onClick={() => c().splitCell().run()}><TableCellsSplit size={16} /></Btn>
      <Sep />
      <Btn label="Baris judul (header) on/off" onClick={() => c().toggleHeaderRow().run()}><PanelTop size={16} /></Btn>
      <Btn label="Kolom judul on/off" onClick={() => c().toggleHeaderColumn().run()}><PanelLeft size={16} /></Btn>
      <Sep />
      <button
        type="button" title="Hapus tabel" aria-label="Hapus tabel"
        onMouseDown={(e) => e.preventDefault()} onClick={() => c().deleteTable().run()}
        className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-bad/15 hover:text-bad"
      ><Trash2 size={16} /></button>
    </BubbleMenu>
  )
}
