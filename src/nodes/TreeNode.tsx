import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { NodeResizer, type NodeProps } from '@xyflow/react'
import { ClipboardCopy, File, FileCode2, FileCog, FileImage, FileJson, FileText, Folder, FolderTree, Pencil } from 'lucide-react'
import type { TreeNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { Handles } from './Handles'
import { EditableText } from './EditableText'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'
import { toast } from '../components/Toast'
import { asciiTree, FILE_COLOR, fileKind, parseTree, TREE, type FileKind, type TreeRow } from '../lib/fileTree'

const ICON: Record<FileKind, typeof File> = {
  folder: Folder, code: FileCode2, style: FileCode2, data: FileJson, doc: FileText, image: FileImage, config: FileCog, file: File,
}
const LINE = '#3a4152'
/** pusat ikon untuk baris di kedalaman `d` (garis konektor anak berada di sini) */
const cx = (d: number) => TREE.PAD_X + d * TREE.INDENT + 7

/** Garis pohon (├ └ │) untuk semua baris dalam satu path SVG. */
function guidePath(rows: TreeRow[]) {
  const R = TREE.ROW
  let d = ''
  rows.forEach((r, i) => {
    const top = i * R, mid = top + R / 2
    r.guides.forEach((g, j) => { if (g) d += `M${cx(j)} ${top}V${top + R}` })
    if (r.depth > 0) {
      const x = cx(r.depth - 1)
      d += `M${x} ${top}V${r.last ? mid : top + R}M${x} ${mid}H${TREE.PAD_X + r.depth * TREE.INDENT - 3}`
    }
    // sambungan dari ikon folder ke anak pertamanya
    if ((rows[i + 1]?.depth ?? -1) > r.depth) d += `M${cx(r.depth)} ${mid + 8}V${top + R}`
  })
  return d
}

/** Struktur folder: pohon folder/file. Double-click isi untuk mengedit sebagai teks berindentasi. */
function TreeNodeImpl({ id, data, selected, height }: NodeProps<TreeNodeT>) {
  const [editing, setEditing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const rows = useMemo(() => parseTree(data.source), [data.source])
  const st = useDocStore.getState

  useEffect(() => { if (editing) ref.current?.focus() }, [editing])
  // node tidak lagi terpilih (klik di kanvas) → keluar dari mode edit
  if (editing && !selected) setEditing(false)

  const copy = () => navigator.clipboard.writeText(asciiTree(rows)).then(() => toast('Struktur folder disalin sebagai teks', 'success'), () => toast('Gagal menyalin', 'error'))

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); setEditing(false) }
    if (e.key === 'Tab') {
      e.preventDefault()
      const ta = e.currentTarget
      // indentasi 2 spasi pada baris kursor; execCommand menjaga undo bawaan textarea
      const v = ta.value, a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1
      if (e.shiftKey) {
        const n = v.slice(a, a + 2).match(/^ {1,2}/)?.[0].length ?? 0
        if (!n) return
        const pos = ta.selectionStart
        ta.setSelectionRange(a, a + n)
        document.execCommand('insertText', false, '')
        ta.setSelectionRange(Math.max(a, pos - n), Math.max(a, pos - n))
      } else {
        const pos = ta.selectionStart
        ta.setSelectionRange(a, a)
        document.execCommand('insertText', false, '  ')
        ta.setSelectionRange(pos + 2, pos + 2)
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      // baris baru mewarisi indentasi baris sebelumnya
      e.preventDefault()
      const ta = e.currentTarget, v = ta.value
      const a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1
      document.execCommand('insertText', false, `\n${v.slice(a).match(/^[ \t]*/)?.[0] ?? ''}`)
    }
  }

  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color}>
        <IconBtn title="Edit sebagai teks (double-click isi)" onClick={() => setEditing((v) => !v)}><span className="flex items-center gap-1 text-xs"><Pencil size={13} />{editing ? 'Selesai' : 'Edit'}</span></IconBtn>
        <IconBtn title="Salin sebagai teks (gaya perintah tree)" onClick={copy}><ClipboardCopy size={14} /></IconBtn>
      </FloatingToolbar>
      {/* tinggi mengikuti jumlah baris; hanya lebar yang bisa diubah */}
      <NodeResizer isVisible={selected} minWidth={TREE.MIN_WIDTH} minHeight={height} maxHeight={height} />
      <Handles />
      <div
        className="flex h-full w-full flex-col overflow-hidden rounded-xl border bg-[#141823]"
        style={{ borderColor: selected ? data.color : '#2a3142' }}
      >
        <div className="flex shrink-0 items-center gap-2 border-b px-3" style={{ height: TREE.HEAD, background: `${data.color}1f`, borderColor: `${data.color}55` }}>
          <FolderTree size={14} style={{ color: data.color }} className="shrink-0" />
          <EditableText value={data.title} placeholder="Judul" onCommit={(v) => st().updateTree(id, { title: v.trim() }, false)} className="min-w-0 flex-1 truncate !text-left text-[13px] font-semibold text-ink" />
          <span className="shrink-0 font-mono text-[10px] text-dim">{rows.filter((r) => r.folder).length} folder · {rows.filter((r) => !r.folder).length} file</span>
        </div>
        {editing ? (
          <textarea
            ref={ref}
            value={data.source}
            spellCheck={false}
            aria-label="Struktur folder (teks berindentasi)"
            placeholder={'src/\n  main.ts'}
            onFocus={() => st().snapshot()}
            onChange={(e) => st().updateTree(id, { source: e.target.value }, false)}
            onBlur={() => setEditing(false)}
            onKeyDown={onKeyDown}
            className="nodrag min-h-0 flex-1 resize-none overflow-hidden whitespace-pre bg-[#0f131d] font-mono text-[12.5px] text-ink outline-none"
            style={{ lineHeight: `${TREE.ROW}px`, padding: `${TREE.PAD_Y}px ${TREE.PAD_X}px` }}
          />
        ) : (
          <div className="relative min-h-0 flex-1" style={{ paddingTop: TREE.PAD_Y }} onDoubleClick={() => setEditing(true)}>
            {rows.length === 0 && <div className="px-3 font-mono text-[12px] leading-6 text-dim">Double-click untuk menulis struktur…</div>}
            <svg className="pointer-events-none absolute left-0" style={{ top: TREE.PAD_Y }} width="100%" height={rows.length * TREE.ROW} aria-hidden>
              <path d={guidePath(rows)} fill="none" stroke={LINE} strokeWidth={1} />
            </svg>
            {rows.map((r, i) => {
              const kind = fileKind(r)
              const Icon = ICON[kind]
              return (
                <div key={i} className="relative flex items-center gap-1.5 pr-3" style={{ height: TREE.ROW, paddingLeft: TREE.PAD_X + r.depth * TREE.INDENT }}>
                  <Icon size={14} className="shrink-0" style={{ color: kind === 'folder' ? data.color : FILE_COLOR[kind] }} fill={kind === 'folder' ? `${data.color}33` : 'none'} />
                  <span className={`truncate font-mono text-[12.5px] ${r.folder ? 'font-medium text-ink' : 'text-ink/85'}`}>{r.name}</span>
                  {r.comment && <span className="min-w-0 truncate font-mono text-[11px] text-dim">— {r.comment}</span>}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}
export const TreeNode = memo(TreeNodeImpl)
