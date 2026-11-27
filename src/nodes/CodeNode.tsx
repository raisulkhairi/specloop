import { lazy, memo, Suspense, useRef, useState } from 'react'
import { NodeResizer, type NodeProps } from '@xyflow/react'
import { Check, Copy, Code2 } from 'lucide-react'
import { LANGUAGES, type CodeNodeT, type Lang } from '../types'
import { useDocStore } from '../store/useDocStore'
import { Handles } from './Handles'
import { FloatingToolbar } from '../components/FloatingToolbar'
import { EditableText } from './EditableText'
import { useWheelScroll } from './useWheelScroll'
import { CODE_MIN_W } from '../lib/codeSize'

const CodeEditor = lazy(() => import('./CodeEditor'))
const LANG_LABEL: Record<Lang, string> = {
  javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', java: 'Java', cpp: 'C++', sql: 'SQL', html: 'HTML', css: 'CSS', json: 'JSON',
}

function CodeNodeImpl({ id, data, selected }: NodeProps<CodeNodeT>) {
  const [copied, setCopied] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  useWheelScroll(scrollRef)
  const update = (patch: Record<string, unknown>) => useDocStore.getState().updateNodeData(id, patch)

  return (
    <>
      <FloatingToolbar id={id} selected={selected} color={data.color} />
      {/* lebar & tinggi bebas diatur; baris yang lebih panjang dari lebar node turun ke bawah (soft wrap) */}
      <NodeResizer isVisible={selected} minWidth={CODE_MIN_W} minHeight={140} />
      <Handles />
      <div
        className="flex h-full w-full flex-col overflow-hidden rounded-xl border bg-[#141823]/95 backdrop-blur"
        style={{ borderColor: selected ? data.color : '#2a3142', boxShadow: selected ? `0 0 24px -6px ${data.color}aa` : '0 12px 30px -10px #000c' }}
      >
        <div className="flex items-center gap-2 border-b border-line bg-[#10141e] px-3 py-1.5">
          <div className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          </div>
          <Code2 size={13} className="ml-1 shrink-0" style={{ color: data.color }} />
          <EditableText
            value={data.title}
            onCommit={(v) => update({ title: v })}
            className="min-w-0 flex-1 truncate !text-left font-mono text-[11.5px] text-muted"
          />
          <select
            value={data.language}
            onChange={(e) => { useDocStore.getState().snapshot(); update({ language: e.target.value }) }}
            className="nodrag rounded-md border border-line bg-card px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-wide outline-none"
            style={{ color: data.color === '#64748b' ? '#cbd5e1' : '#d2bbff' }}
          >
            {LANGUAGES.map((l) => <option key={l} value={l}>{LANG_LABEL[l]}</option>)}
          </select>
          <button
            title="Copy code"
            className="nodrag rounded-md p-1 text-muted transition hover:bg-card-hi hover:text-ink"
            onClick={async () => {
              await navigator.clipboard.writeText(data.code)
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            }}
          >
            {copied ? <Check size={13} className="text-ok" /> : <Copy size={13} />}
          </button>
        </div>
        <div ref={scrollRef} className="nodrag min-h-0 flex-1 cursor-text overflow-y-auto overflow-x-hidden scroll-thin" onFocus={() => useDocStore.getState().snapshot()}>
          <Suspense fallback={<pre className="whitespace-pre-wrap break-words px-3 py-1 font-mono text-[12.5px] leading-[1.4] text-[#a9b1d6]">{data.code}</pre>}>
            <CodeEditor value={data.code} language={data.language} onChange={(v) => update({ code: v })} />
          </Suspense>
        </div>
      </div>
    </>
  )
}
export const CodeNode = memo(CodeNodeImpl)
