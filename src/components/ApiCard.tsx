import { useMemo } from 'react'
import { Webhook } from 'lucide-react'
import type { ApiData } from '../types'
import { API, apiLayout, CODE_COLORS, highlightLine, METHOD_COLOR, statusColor, urlParts, type Block } from '../lib/apiContract'

type Props = {
  data: ApiData
  /** isi judul (mis. teks yang bisa diedit di kanvas); default = teks biasa */
  title?: React.ReactNode
  borderColor?: string
  onDoubleClick?: React.MouseEventHandler<HTMLDivElement>
}

/** Tampilan kartu API contract — dipakai node kanvas dan embed di Doc. Tinggi = apiLayout(data).height. */
export function ApiCard({ data, title, borderColor = '#2a3142', onDoubleClick }: Props) {
  const layout = useMemo(() => apiLayout(data), [data])
  const mc = METHOD_COLOR[data.method] ?? '#64748b'
  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border bg-[#141823]" style={{ borderColor, minHeight: layout.height }} onDoubleClick={onDoubleClick}>
      <div className="flex items-center gap-2 border-b border-line px-3" style={{ height: API.TITLE, background: `${data.color}1a` }}>
        <Webhook size={14} style={{ color: data.color }} className="shrink-0" />
        <div className="min-w-0 flex-1">{title ?? <div className="truncate text-[13px] font-semibold text-ink">{data.title}</div>}</div>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-dim">API</span>
      </div>
      <div className="flex items-center gap-2.5 border-b border-line px-3" style={{ height: API.URL }}>
        <span className="shrink-0 rounded-md px-2 py-0.5 font-mono text-[11.5px] font-bold" style={{ color: mc, background: `${mc}22`, border: `1px solid ${mc}55` }}>{data.method}</span>
        <span className="min-w-0 truncate font-mono text-[13px] text-ink">
          {data.url ? urlParts(data.url).map((p, i) => <span key={i} className={p.param ? 'text-[#e0af68]' : undefined}>{p.text}</span>) : <span className="text-dim">/path</span>}
        </span>
      </div>
      {layout.blocks.map((b, i) => <BlockView key={i} b={b} />)}
    </div>
  )
}

function BlockView({ b }: { b: Block }) {
  const style = { top: b.y, left: 0, right: 0 } as const
  switch (b.kind) {
    case 'text':
      return (
        <div className="absolute px-3" style={style}>
          {b.lines.map((l, i) => <div key={i} className="truncate text-[12px] text-muted" style={{ height: API.ROW, lineHeight: `${API.ROW}px` }}>{l}</div>)}
        </div>
      )
    case 'section':
      return (
        <div className="absolute flex items-end gap-2 px-3 pb-1.5" style={{ ...style, height: API.SECTION }}>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-dim">{b.label}</span>
          {b.extra && <span className="rounded bg-white/[0.06] px-1.5 font-mono text-[9.5px] leading-4 text-dim">{b.extra}</span>}
          <span className="mb-[5px] h-px flex-1 bg-line" />
        </div>
      )
    case 'kv':
      return (
        <div className="absolute px-3 font-mono text-[11.5px]" style={style}>
          {b.rows.map((r, i) => (
            <div key={i} className="flex min-w-0 items-center gap-1.5 whitespace-pre" style={{ height: API.ROW }}>
              <span className="shrink-0" style={{ color: CODE_COLORS.key }}>{r.key}</span>
              {r.value && <><span style={{ color: CODE_COLORS.punct }}>:</span><span className="truncate" style={{ color: CODE_COLORS.string }}>{r.value}</span></>}
              {r.note && <span className="truncate text-dim">— {r.note}</span>}
            </div>
          ))}
        </div>
      )
    case 'code':
      return (
        <div className="absolute overflow-hidden rounded-md bg-[#0f131d] font-mono text-[11.5px]" style={{ top: b.y, left: API.PAD_X, right: API.PAD_X, height: b.lines.length * API.ROW }}>
          {b.lines.map((l, i) => (
            <div key={i} className="overflow-hidden whitespace-pre px-2.5" style={{ height: API.ROW, lineHeight: `${API.ROW}px` }}>
              {highlightLine(l).map((t, j) => <span key={j} style={{ color: t.color }}>{t.text}</span>)}
            </div>
          ))}
        </div>
      )
    case 'response': {
      const c = statusColor(b.res.status)
      return (
        <div className="absolute flex items-center gap-2 px-3" style={{ ...style, height: API.RESP }}>
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c }} />
          <span className="font-mono text-[12px] font-bold" style={{ color: c }}>{b.res.status}</span>
          <span className="min-w-0 truncate text-[12px] text-muted">{b.res.description}</span>
        </div>
      )
    }
  }
}

