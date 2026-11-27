import { memo, useMemo, useState } from 'react'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { FileText, Pencil, Terminal } from 'lucide-react'
import type { ApiNodeT } from '../types'
import { useDocStore } from '../store/useDocStore'
import { Handles } from './Handles'
import { EditableText } from './EditableText'
import { FloatingToolbar, IconBtn } from '../components/FloatingToolbar'
import { ApiEditor } from '../components/ApiEditor'
import { toast } from '../components/Toast'
import { API, apiLayout, responseHandleId, toCurl, toMarkdown } from '../lib/apiContract'
import { ApiCard } from '../components/ApiCard'
import { usePresentedResponse } from '../store/usePresentation'

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(() => toast(`${what} disalin ke clipboard`, 'success'), () => toast('Gagal menyalin', 'error'))

/** API contract: method + URL, header, query, body request, dan response per status. Double-click untuk mengedit. */
function ApiNodeImpl({ id, data, selected, height }: NodeProps<ApiNodeT>) {
  const [editing, setEditing] = useState(false)
  const presentedResponse = usePresentedResponse(id)
  // titik sambung per response: kiri & kanan di baris status-nya
  const resRows = useMemo(() => apiLayout(data).blocks.flatMap((b) => (b.kind === 'response' ? [{ id: b.res.id, y: b.y + API.RESP / 2 }] : [])), [data])

  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color}>
        <IconBtn title="Edit kontrak API (double-click)" onClick={() => setEditing(true)}><span className="flex items-center gap-1 text-xs"><Pencil size={13} />Edit</span></IconBtn>
        <IconBtn title="Salin sebagai cURL" onClick={() => copy(toCurl(data), 'Perintah cURL')}><Terminal size={14} /></IconBtn>
        <IconBtn title="Salin sebagai Markdown (untuk Doc / README)" onClick={() => copy(toMarkdown(data), 'Markdown')}><FileText size={14} /></IconBtn>
      </FloatingToolbar>
      {/* tinggi mengikuti isi; hanya lebar yang bisa diubah */}
      <NodeResizer isVisible={selected} minWidth={API.MIN_WIDTH} minHeight={height} maxHeight={height} />
      <Handles />
      {resRows.map((r) => (
        <span key={r.id}>
          <Handle type="source" position={Position.Left} id={responseHandleId(r.id, 'l')} style={{ top: r.y }} />
          <Handle type="source" position={Position.Right} id={responseHandleId(r.id, 'r')} style={{ top: r.y }} />
        </span>
      ))}
      <ApiCard
        data={data}
        activeResponse={presentedResponse}
        borderColor={selected ? data.color : '#2a3142'}
        onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('[data-inline-edit]')) setEditing(true) }}
        title={(
          <div data-inline-edit>
            <EditableText value={data.title} placeholder="Nama endpoint" onCommit={(v) => useDocStore.getState().updateApi(id, { title: v.trim() }, false)} className="truncate !text-left text-[13px] font-semibold text-ink" />
          </div>
        )}
      />
      {editing && <ApiEditor data={data} onClose={() => setEditing(false)} onSave={(next) => { useDocStore.getState().updateApi(id, next); setEditing(false) }} />}
    </>
  )
}

export const ApiNode = memo(ApiNodeImpl)
