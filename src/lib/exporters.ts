import { getNodesBounds, getViewportForBounds } from '@xyflow/react'
import { toPng } from 'html-to-image'
import type { AppEdge, AppNode } from '../types'
import { getImageBase64, putImageWithId } from './imageStore'
import { buildSvg, exportedNodes, type SvgOutput } from './svgExport'
import { canvasMeasure } from './measure'
import { tokenizeCode, type CodeToken } from './codeTokens'
import { useRoutes } from '../components/EdgeRoutes'
import { tableSql } from './erdCanvas'

const download = (href: string, name: string) => {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
}
const safe = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'design'

export type ExportOpts = { selectedOnly?: boolean }

export async function exportPng(allNodes: AppNode[], edges: AppEdge[], name: string, opts: ExportOpts = {}) {
  const nodes = exportedNodes(allNodes, !!opts.selectedOnly)
  if (!nodes.length) return
  const keep = new Set(nodes.map((n) => n.id))
  const keepEdge = new Set(edges.filter((e) => keep.has(e.source) && keep.has(e.target)).map((e) => e.id))
  const bounds = getNodesBounds(nodes)
  const pad = 60
  const width = Math.min(4096, Math.ceil(bounds.width + pad * 2))
  const height = Math.min(4096, Math.ceil(bounds.height + pad * 2))
  const vp = getViewportForBounds(bounds, width, height, 0.1, 2, pad / Math.max(width, height))
  const el = document.querySelector<HTMLElement>('.react-flow__viewport')
  if (!el) return
  const url = await toPng(el, {
    backgroundColor: '#0b0f19',
    width, height, pixelRatio: 2,
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
    filter: (n) => {
      if (!(n instanceof Element)) return true
      if (n.classList?.contains('react-flow__node-toolbar')) return false
      if (!opts.selectedOnly) return true
      // selection only: drop other nodes/arrows/labels that happen to be in the same area
      if (n.classList.contains('react-flow__node')) return keep.has(n.getAttribute('data-id') ?? '')
      if (n.classList.contains('react-flow__edge')) return keepEdge.has(n.getAttribute('data-id') ?? '')
      if (n.hasAttribute('data-edge-id')) return keepEdge.has(n.getAttribute('data-edge-id') ?? '')
      return true
    },
  })
  download(url, `${safe(name)}${opts.selectedOnly ? '-selection' : ''}.png`)
}

export async function exportJson(name: string, nodes: AppNode[], edges: AppEdge[]) {
  // images are embedded as data URLs so the JSON file can be opened anywhere
  const images: Record<string, string> = {}
  for (const n of nodes) {
    if (n.type !== 'image' || images[n.data.imageId]) continue
    const b = await getImageBase64(n.data.imageId)
    if (b) images[n.data.imageId] = `data:${b.media_type};base64,${b.data}`
  }
  const blob = new Blob([JSON.stringify({ app: 'specsight', version: 2, name, nodes, edges, images }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  download(url, `${safe(name)}.json`)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function readJsonFile(file: File): Promise<{ name: string; nodes: AppNode[]; edges: AppEdge[] }> {
  const data = JSON.parse(await file.text())
  if (!Array.isArray(data?.nodes) || !Array.isArray(data?.edges)) throw new Error('File is not a valid Specsight design')
  const images = (data.images ?? {}) as Record<string, string>
  const ids = new Map<string, string>()
  for (const [id, dataUrl] of Object.entries(images)) {
    const blob = await (await fetch(dataUrl)).blob()
    ids.set(id, await putImageWithId(id, blob))
  }
  // legacy image ids (without extension) are replaced by file ids in assets/
  const nodes = (data.nodes as AppNode[]).map((n) => (n.type === 'image' && ids.has(n.data.imageId) ? { ...n, data: { ...n.data, imageId: ids.get(n.data.imageId)! } } : n))
  return { name: String(data.name ?? file.name.replace(/\.json$/, '')), nodes, edges: data.edges }
}

// ---------------------------------------------------------------- vector SVG & PDF

async function svgFor(allNodes: AppNode[], edges: AppEdge[], opts: ExportOpts): Promise<SvgOutput | null> {
  const nodes = exportedNodes(allNodes, !!opts.selectedOnly)
  if (!nodes.length) return null
  await document.fonts?.ready
  const images: Record<string, string> = {}
  const code: Record<string, CodeToken[][]> = {}
  await Promise.all(nodes.map(async (n) => {
    if (n.type === 'image' && !images[n.data.imageId]) {
      const b = await getImageBase64(n.data.imageId)
      if (b) images[n.data.imageId] = `data:${b.media_type};base64,${b.data}`
    }
    if (n.type === 'code') code[n.id] = await tokenizeCode(n.data.code, n.data.language)
  }))
  return buildSvg({ nodes: allNodes, edges, routes: useRoutes.getState().routes, images, code, measure: canvasMeasure, selectedOnly: opts.selectedOnly })
}

/** SQL DDL from ERD tables (all, or the selected ones). */
export function exportSql(name: string, nodes: AppNode[], edges: AppEdge[], opts: ExportOpts = {}) {
  const only = opts.selectedOnly ? exportedNodes(nodes, true).filter((n) => n.type === 'table').map((n) => n.id) : undefined
  if (!nodes.some((n) => n.type === 'table' && (!only || only.includes(n.id)))) return false
  const url = URL.createObjectURL(new Blob([`${tableSql(nodes, edges, only)}\n`], { type: 'application/sql' }))
  download(url, `${safe(name)}${opts.selectedOnly ? '-selection' : ''}.sql`)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

export async function exportSvg(name: string, nodes: AppNode[], edges: AppEdge[], opts: ExportOpts = {}) {
  const out = await svgFor(nodes, edges, opts)
  if (!out) return false
  const url = URL.createObjectURL(new Blob([out.svg], { type: 'image/svg+xml' }))
  download(url, `${safe(name)}${opts.selectedOnly ? '-selection' : ''}.svg`)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** PDF fonts: Inter & JetBrains Mono embedded (OFL, public/fonts) — style keys follow svg2pdf. */
const PDF_FONTS: { file: string; family: string; styles: string[] }[] = [
  { file: 'Inter-Regular.ttf', family: 'Inter', styles: ['normal', '500normal'] },
  { file: 'Inter-SemiBold.ttf', family: 'Inter', styles: ['600normal'] },
  { file: 'Inter-Bold.ttf', family: 'Inter', styles: ['bold', '700normal'] },
  { file: 'JetBrainsMono-Regular.ttf', family: 'JetBrains Mono', styles: ['normal', '500normal'] },
  { file: 'JetBrainsMono-SemiBold.ttf', family: 'JetBrains Mono', styles: ['600normal', 'bold', '700normal'] },
]
let fontData: Promise<Record<string, string>> | null = null
function loadPdfFonts(): Promise<Record<string, string>> {
  fontData ??= Promise.all(PDF_FONTS.map(async (f) => {
    const res = await fetch(`${import.meta.env.BASE_URL}fonts/${f.file}`)
    if (!res.ok) throw new Error(`Font ${f.file} could not be loaded`)
    return [f.file, await blobToBase64(await res.blob())] as const
  })).then(Object.fromEntries).catch((e) => { fontData = null; throw e })
  return fontData
}
const blobToBase64 = (b: Blob) => new Promise<string>((ok, fail) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1] ?? '')
  r.onerror = () => fail(r.error)
  r.readAsDataURL(b)
})

/** PDF page size limit (14 400 pt ≈ 5 m); larger diagrams are scaled down. */
const PDF_MAX_PT = 14400

export async function exportPdf(name: string, nodes: AppNode[], edges: AppEdge[], opts: ExportOpts = {}) {
  const out = await svgFor(nodes, edges, opts)
  if (!out) return false
  const [{ jsPDF }, { svg2pdf }, fonts] = await Promise.all([import('jspdf'), import('svg2pdf.js'), loadPdfFonts()])
  const scale = Math.min(0.75, PDF_MAX_PT / Math.max(out.width, out.height)) // px → pt
  const w = out.width * scale, h = out.height * scale
  const doc = new jsPDF({ unit: 'pt', format: [w, h], orientation: w > h ? 'landscape' : 'portrait', compress: true })
  for (const f of PDF_FONTS) {
    doc.addFileToVFS(f.file, fonts[f.file])
    for (const st of f.styles) doc.addFont(f.file, f.family, st)
  }
  // svg2pdf reads the SVG from the DOM; mounted temporarily off-screen
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden'
  host.innerHTML = out.svg.replace(/^<\?xml[^>]*>\s*/, '')
  document.body.appendChild(host)
  try {
    await svg2pdf(host.querySelector('svg')!, doc, { x: 0, y: 0, width: w, height: h })
  } finally {
    host.remove()
  }
  doc.save(`${safe(name)}${opts.selectedOnly ? '-selection' : ''}.pdf`)
  return true
}
