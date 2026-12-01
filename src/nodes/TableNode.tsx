import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { ArrowDown, ArrowUp, ClipboardCopy, KeyRound, Link2, Plus, Table2, Trash2 } from 'lucide-react'
import type { Column, TableData, TableNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { EditableText } from './EditableText'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'
import { Btn } from '../components/EdgeStyleControls'
import { toast } from '../components/Toast'
import { cid, rowCenter, TABLE } from '../../shared/erd'
import { tableSql } from '../lib/erdCanvas'

const PK_COLOR = '#f59e0b', FK_COLOR = '#22d3ee'

/** ERD table: name header + column rows. Drag from the dot on a row's edge to a row of another table to create an FK → PK relation. */
function TableNodeImpl({ id, data, selected, height }: NodeProps<TableNodeT>) {
  const [picked, setPicked] = useState<string | null>(null)
  const active = selected ? data.columns.find((c) => c.id === picked) : undefined
  const st = useDocStore.getState
  /** EditableText already snapshots before commit → text edits without a snapshot; toolbar buttons with a snapshot */
  const save = (next: Partial<TableData>, snap = true) => st().updateTable(id, { ...data, ...next }, snap)
  const setCol = (colId: string, patch: Partial<Column>, snap = true) => save({ columns: data.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)) }, snap)

  const addColumn = () => {
    const col: Column = { id: cid(), name: `column_${data.columns.length + 1}`, type: 'varchar(255)', nullable: true }
    save({ columns: [...data.columns, col] })
    setPicked(col.id)
  }
  const move = (dir: -1 | 1) => {
    const i = data.columns.findIndex((c) => c.id === picked), j = i + dir
    if (i < 0 || j < 0 || j >= data.columns.length) return
    const columns = [...data.columns]
    ;[columns[i], columns[j]] = [columns[j], columns[i]]
    save({ columns })
  }
  const removeColumn = () => {
    if (data.columns.length <= 1) { toast('A table must have at least one column', 'error'); return }
    st().removeTableColumn(id, picked!)
    setPicked(null)
  }

  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color}>
        <IconBtn title="Add column" onClick={addColumn}><span className="flex items-center gap-1 text-xs"><Plus size={14} />Column</span></IconBtn>
        <IconBtn
          title="Copy as SQL (CREATE TABLE)"
          onClick={() => navigator.clipboard.writeText(tableSql(st().nodes, st().edges, [id])).then(() => toast('SQL copied to clipboard', 'success'), () => toast('Copy failed', 'error'))}
        ><ClipboardCopy size={14} /></IconBtn>
      </FloatingToolbar>
      {/* height follows the column count; only the width can be changed */}
      <NodeResizer isVisible={selected} minWidth={180} minHeight={height} maxHeight={height} />
      <Handle type="source" position={Position.Left} id="tbl:l" style={{ top: TABLE.HEAD / 2 }} />
      <Handle type="source" position={Position.Right} id="tbl:r" style={{ top: TABLE.HEAD / 2 }} />
      {data.columns.map((c, i) => (
        <span key={c.id}>
          <Handle type="source" position={Position.Left} id={`col:${c.id}:l`} style={{ top: rowCenter(i) }} />
          <Handle type="source" position={Position.Right} id={`col:${c.id}:r`} style={{ top: rowCenter(i) }} />
        </span>
      ))}
      <div
        className="h-full w-full overflow-hidden rounded-xl border bg-[#141823]"
        style={{ borderColor: selected ? data.color : '#2a3142', boxShadow: selected ? `0 0 24px -6px ${data.color}aa` : '0 12px 30px -10px #000c' }}
      >
        <div className="flex items-center gap-2 px-3" style={{ height: TABLE.HEAD, background: `${data.color}26`, borderBottom: `1px solid ${data.color}66` }}>
          <Table2 size={14} style={{ color: data.color }} className="shrink-0" />
          <EditableText value={data.name} placeholder="table_name" onCommit={(v) => v.trim() && save({ name: v.trim() }, false)} className="min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold text-ink" />
        </div>
        {data.columns.map((c, i) => (
          <div
            key={c.id}
            onClick={() => setPicked(c.id)}
            className={`flex items-center gap-1.5 px-2.5 ${active?.id === c.id ? 'bg-violet/20' : i % 2 ? 'bg-white/[0.02]' : ''}`}
            style={{ height: TABLE.ROW }}
          >
            <span className="grid w-4 shrink-0 place-items-center">
              {c.pk ? <KeyRound size={12} style={{ color: PK_COLOR }} /> : c.fk ? <Link2 size={12} style={{ color: FK_COLOR }} /> : null}
            </span>
            <EditableText
              value={c.name}
              onCommit={(v) => v.trim() && setCol(c.id, { name: v.trim() }, false)}
              className={`min-w-0 flex-1 truncate text-left text-[12.5px] ${c.pk ? 'font-semibold text-ink' : 'text-ink/90'}`}
            />
            {c.unique && !c.pk && <span className="rounded border border-line-hi px-1 font-mono text-[9px] text-muted">UQ</span>}
            <EditableText
              value={c.type}
              onCommit={(v) => v.trim() && setCol(c.id, { type: v.trim() }, false)}
              className="max-w-[45%] truncate text-right font-mono text-[11px] text-muted"
            />
            <span className="w-2 shrink-0 font-mono text-[11px] text-dim" title={c.nullable ? 'Nullable' : undefined}>{c.nullable ? '?' : ''}</span>
          </div>
        ))}
      </div>

      {active && createPortal(
        <div
          className="nodrag nopan fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-card/95 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="mr-1 max-w-36 truncate font-mono text-[10.5px] text-dim">{data.name}.{active.name}</span>
          <Btn title="Primary key" active={!!active.pk} onClick={() => setCol(active.id, { pk: !active.pk, ...(!active.pk ? { nullable: false } : {}) })}><span className="flex items-center gap-1 px-0.5 font-mono text-[10.5px]"><KeyRound size={12} />PK</span></Btn>
          <Btn title="Foreign key" active={!!active.fk} onClick={() => setCol(active.id, { fk: !active.fk })}><span className="flex items-center gap-1 px-0.5 font-mono text-[10.5px]"><Link2 size={12} />FK</span></Btn>
          <Btn title="Unique" active={!!active.unique} onClick={() => setCol(active.id, { unique: !active.unique })}><span className="px-0.5 font-mono text-[10.5px]">UQ</span></Btn>
          <Btn title="Nullable" active={!!active.nullable} onClick={() => setCol(active.id, { nullable: !active.nullable })}><span className="px-0.5 font-mono text-[10.5px]">NULL</span></Btn>
          <div className="mx-0.5 h-5 w-px bg-line" />
          <Btn title="Move up" onClick={() => move(-1)}><ArrowUp size={14} /></Btn>
          <Btn title="Move down" onClick={() => move(1)}><ArrowDown size={14} /></Btn>
          <Btn title="Delete column (its relations are deleted too)" danger onClick={removeColumn}><Trash2 size={14} /></Btn>
        </div>,
        document.body,
      )}
    </>
  )
}
export const TableNode = memo(TableNodeImpl)
