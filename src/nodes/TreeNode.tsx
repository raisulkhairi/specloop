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
/** icon center for a row at depth `d` (the child connector line sits here) */
const cx = (d: number) => TREE.PAD_X + d * TREE.INDENT + 7

/** Tree lines (├ └ │) for all rows in a single SVG path. */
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
    // connector from the folder icon to its first child
    if ((rows[i + 1]?.depth ?? -1) > r.depth) d += `M${cx(r.depth)} ${mid + 8}V${top + R}`
  })
  return d
}

/** Folder structure: a folder/file tree. Double-click the content to edit it as indented text. */
function TreeNodeImpl({ id, data, selected, height }: NodeProps<TreeNodeT>) {
  const [editing, setEditing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const rows = useMemo(() => parseTree(data.source), [data.source])
  const st = useDocStore.getState

  useEffect(() => { if (editing) ref.current?.focus() }, [editing])
  // node no longer selected (click on the canvas) → leave edit mode
  if (editing && !selected) setEditing(false)

  const copy = () => navigator.clipboard.writeText(asciiTree(rows)).then(() => toast('Folder structure copied as text', 'success'), () => toast('Copy failed', 'error'))

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); setEditing(false) }
    if (e.key === 'Tab') {
      e.preventDefault()
      const ta = e.currentTarget
      // 2-space indent on the cursor line; execCommand keeps the textarea's native undo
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
      // a new line inherits the previous line's indentation
      e.preventDefault()
      const ta = e.currentTarget, v = ta.value
      const a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1
      document.execCommand('insertText', false, `\n${v.slice(a).match(/^[ \t]*/)?.[0] ?? ''}`)
    }
  }

  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color}>
        <IconBtn title="Edit as text (double-click the content)" onClick={() => setEditing((v) => !v)}><span className="flex items-center gap-1 text-xs"><Pencil size={13} />{editing ? 'Done' : 'Edit'}</span></IconBtn>
        <IconBtn title="Copy as text (tree command style)" onClick={copy}><ClipboardCopy size={14} /></IconBtn>
      </FloatingToolbar>
      {/* height follows the row count; only the width can be changed */}
      <NodeResizer isVisible={selected} minWidth={TREE.MIN_WIDTH} minHeight={height} maxHeight={height} />
      <Handles />
      <div
        className="flex h-full w-full flex-col overflow-hidden rounded-xl border bg-[#141823]"
        style={{ borderColor: selected ? data.color : '#2a3142' }}
      >
        <div className="flex shrink-0 items-center gap-2 border-b px-3" style={{ height: TREE.HEAD, background: `${data.color}1f`, borderColor: `${data.color}55` }}>
          <FolderTree size={14} style={{ color: data.color }} className="shrink-0" />
          <EditableText value={data.title} placeholder="Title" onCommit={(v) => st().updateTree(id, { title: v.trim() }, false)} className="min-w-0 flex-1 truncate !text-left text-[13px] font-semibold text-ink" />
          <span className="shrink-0 font-mono text-[10px] text-dim">{rows.filter((r) => r.folder).length} folders · {rows.filter((r) => !r.folder).length} files</span>
        </div>
        {editing ? (
          <textarea
            ref={ref}
            value={data.source}
            spellCheck={false}
            aria-label="Folder structure (indented text)"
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
            {rows.length === 0 && <div className="px-3 font-mono text-[12px] leading-6 text-dim">Double-click to write the structure…</div>}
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
