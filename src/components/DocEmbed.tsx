import { useContext, useEffect, useId, useMemo, useState } from 'react'
import { ExternalLink, Link2Off } from 'lucide-react'
import type { AppEdge, AppNode } from '../types'
import { useCanvasSource } from '../store/useCanvasSource'
import { displayName } from '../../shared/fileApi'
import { buildSvg, exportedNodes } from '../lib/svgExport'
import { canvasMeasure } from '../lib/measure'
import { TYPE_LABEL, type EmbedRef } from '../lib/embed'
import { EmbedNav } from '../lib/embedContext'
import { nodeLabel } from '../lib/presentation'
import { getImageBase64 } from '../lib/imageStore'
import { tokenizeCode, type CodeToken } from '../lib/codeTokens'
import { ApiCard } from './ApiCard'

/** A canvas element embedded in a Doc. Always reads the latest data from its Editor file. */
export function DocEmbed({ embed, framed = true }: { embed: EmbedRef; framed?: boolean }) {
  const src = useCanvasSource(embed.doc)
  const { nodes, edges } = src
  const doc = { name: displayName(embed.doc) }
  const target = embed.node ? nodes.find((n) => n.id === embed.node) : undefined
  const open = useContext(EmbedNav)

  if (src.loading) return <div className="not-prose my-4 h-16 animate-pulse rounded-xl border border-line bg-card/40" aria-label="Loading embed" />
  const missing = !src.exists ? `Editor file "${embed.doc}" not found (it may have been deleted or moved).`
    : src.error ? `Editor file "${doc.name}" could not be read: ${src.error}`
    : embed.node && !target ? `Element not found in "${doc.name}" (it may have been deleted).`
    : !nodes.length ? `Canvas "${doc.name}" is still empty.` : null
  if (missing)
    return (
      <div className="not-prose my-4 flex items-center gap-2.5 rounded-xl border border-dashed border-bad/50 bg-bad/5 px-4 py-3 text-[13px] text-bad" role="note">
        <Link2Off size={15} className="shrink-0" /> <span>Broken embed — {missing}</span>
      </div>
    )

  const body = target?.type === 'api'
    ? <div style={{ width: '100%', maxWidth: Math.max(target.measured?.width ?? target.width ?? 440, 520) }}><ApiCard data={target.data} /></div>
    : <SvgEmbed nodes={nodes} edges={edges} only={target?.id} />
  if (!framed) return body

  const label = target ? nodeLabel(target).replace(/\s+/g, ' ').trim() || TYPE_LABEL[target.type] : 'Whole canvas'
  return (
    <figure className="embed not-prose my-5">
      <figcaption className="mb-1.5 flex items-center gap-2 font-mono text-[11px] text-dim">
        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 uppercase tracking-wider">{target ? TYPE_LABEL[target.type] : 'Canvas'}</span>
        <span className="min-w-0 truncate">{label} · {doc!.name}</span>
        <span className="flex-1" />
        {open && (
          <button onClick={() => open(embed.doc, target?.id)} className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-muted hover:bg-card-hi hover:text-ink" title="Open this element in the Editor to edit it">
            <ExternalLink size={12} /> Open in Editor
          </button>
        )}
      </figcaption>
      {body}
    </figure>
  )
}

/** Render a vector SVG (same renderer as Export) for one element + its contents, or the whole canvas. */
function SvgEmbed({ nodes, edges, only }: { nodes: AppNode[]; edges: AppEdge[]; only?: string }) {
  const prefix = `e${useId().replace(/[^a-zA-Z0-9]/g, '')}_`
  const marked = useMemo(() => (only ? nodes.map((n) => ({ ...n, selected: n.id === only }) as AppNode) : nodes), [nodes, only])
  const scope = useMemo(() => exportedNodes(marked, !!only), [marked, only])
  const assets = useAssets(scope)
  const out = useMemo(
    () => buildSvg({ nodes: marked, edges, selectedOnly: !!only, measure: canvasMeasure, images: assets.images, code: assets.code, padding: 16, background: null, idPrefix: prefix }),
    [marked, edges, only, assets, prefix],
  )
  if (!out) return null
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-[#0b0f19] p-2 scroll-thin">
      <div
        className="mx-auto [&>svg]:h-auto [&>svg]:max-w-full"
        style={{ width: out.width, maxWidth: '100%' }}
        role="img"
        aria-label={only ? `Diagram: ${nodeLabel(scope.find((n) => n.id === only)!)}` : 'Canvas diagram'}
        dangerouslySetInnerHTML={{ __html: out.svg.replace(/^<\?xml[^>]*\?>\s*/, '') }}
      />
    </div>
  )
}

type Need = { id: string; kind: 'code'; code: string; lang: string } | { id: string; kind: 'image'; imageId: string }
/** Color tokens for code blocks & image data load async; the SVG re-renders once ready. */
function useAssets(nodes: AppNode[]) {
  const key = JSON.stringify(nodes.flatMap((n): Need[] => (n.type === 'code' ? [{ id: n.id, kind: 'code', code: n.data.code, lang: n.data.language }] : n.type === 'image' ? [{ id: n.id, kind: 'image', imageId: n.data.imageId }] : [])))
  const needs = useMemo(() => JSON.parse(key) as Need[], [key])
  const [assets, setAssets] = useState<{ images: Record<string, string>; code: Record<string, CodeToken[][]> }>({ images: {}, code: {} })
  useEffect(() => {
    if (!needs.length) return
    let alive = true
    ;(async () => {
      const images: Record<string, string> = {}, code: Record<string, CodeToken[][]> = {}
      await Promise.all(needs.map(async (n) => {
        if (n.kind === 'code') code[n.id] = await tokenizeCode(n.code, n.lang as never)
        else { const b = await getImageBase64(n.imageId); if (b) images[n.imageId] = `data:${b.media_type};base64,${b.data}` }
      }))
      if (alive) setAssets({ images, code })
    })()
    return () => { alive = false }
  }, [needs])
  return assets
}
