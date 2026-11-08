import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  Background, BackgroundVariant, ConnectionMode, Controls, MarkerType, MiniMap, ReactFlow, useNodesInitialized, useReactFlow,
  type EdgeTypes, type NodeTypes,
} from '@xyflow/react'
import { CLIPBOARD_MARKER, useDocStore } from '../store/useDocStore'
import { ShapeNode } from '../nodes/ShapeNode'
import { CodeNode } from '../nodes/CodeNode'
import { StickyNode, TextNode } from '../nodes/TextNode'
import { FloatingEdge } from '../nodes/FloatingEdge'
import { ImageNode } from '../nodes/ImageNode'
import { ArrowNode } from '../nodes/ArrowNode'
import { SequenceNode } from '../nodes/SequenceNode'
import { FrameNode } from '../nodes/FrameNode'
import { SwimlaneNode } from '../nodes/SwimlaneNode'
import { TableNode } from '../nodes/TableNode'
import { TreeNode } from '../nodes/TreeNode'
import { ApiNode } from '../nodes/ApiNode'
import { looksLikeTree } from '../lib/fileTree'
import { descendants, frameFirst, isContainer, isFrame, reassignDropped } from '../lib/frames'
import { usePresentation } from '../store/usePresentation'
import { SelectionToolbar } from './SelectionToolbar'
import type { ArrangeOp } from '../lib/align'
import { addImagesToCanvas, fetchImageUrl, imageFiles, IMAGE_URL_RE } from '../lib/insertImages'
import { toast } from './Toast'
import { EdgeToolbar } from './EdgeToolbar'
import { EdgeRoutesComputer } from './EdgeRoutes'
import { makeNode, type NewNodeSpec } from '../lib/nodeFactory'
import { detectMermaid } from '../../shared/mermaid'
import { looksLikeSql } from '../../shared/erd'
import { useMermaidImport } from '../lib/useMermaidImport'
import { useFocusRequest } from '../lib/embedContext'
import type { AppNode } from '../types'

const nodeTypes: NodeTypes = { shape: ShapeNode, code: CodeNode, text: TextNode, sticky: StickyNode, image: ImageNode, arrow: ArrowNode, sequence: SequenceNode, frame: FrameNode, swimlane: SwimlaneNode, table: TableNode, tree: TreeNode, api: ApiNode }
const edgeTypes: EdgeTypes = { floating: FloatingEdge }
const defaultEdgeOptions = { type: 'floating', markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: '#8b93a7' } }

export const DND_MIME = 'application/x-syntext'
/** Shortcut align gaya Figma: Alt+A/H/D, Alt+W/V/S, Alt+Shift+H/V. */
const ARRANGE_KEYS: Record<string, ArrangeOp> = { KeyA: 'left', KeyH: 'hcenter', KeyD: 'right', KeyW: 'top', KeyV: 'vcenter', KeyS: 'bottom' }
const ARRANGE_KEYS_SHIFT: Record<string, ArrangeOp> = { KeyH: 'distribute-h', KeyV: 'distribute-v' }

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || !!t.closest('.cm-editor'))

export function Canvas({ tool = 'select' }: { tool?: 'select' | 'hand' }) {
  const nodes = useDocStore((s) => s.nodes)
  const edges = useDocStore((s) => s.edges)
  const onNodesChange = useDocStore((s) => s.onNodesChange)
  const onEdgesChange = useDocStore((s) => s.onEdgesChange)
  const onConnect = useDocStore((s) => s.onConnect)
  const { screenToFlowPosition, fitView } = useReactFlow()
  // dibuka dari embed di Doc → pilih elemennya & arahkan kamera ke sana
  const focusId = useFocusRequest((s) => s.nodeId)
  const initialized = useNodesInitialized()
  useEffect(() => {
    if (!focusId || !initialized) return
    useFocusRequest.setState({ nodeId: null })
    const st = useDocStore.getState()
    if (!st.nodes.some((n) => n.id === focusId)) return
    useDocStore.setState({ nodes: st.nodes.map((n) => ({ ...n, selected: n.id === focusId }) as AppNode) })
    // tunggu fitView awal kanvas selesai
    const t = setTimeout(() => fitView({ nodes: [{ id: focusId }], padding: 0.35, maxZoom: 1, duration: 400 }), 60)
    return () => clearTimeout(t)
  }, [focusId, initialized, fitView])
  const pointer = useRef<{ x: number; y: number } | null>(null) // posisi kursor terakhir di kanvas (layar)
  const importMermaidText = useMermaidImport()
  // frame dirender lebih dulu dan zIndex rendah → selalu di belakang isinya, juga saat terpilih
  const presenting = usePresentation((s) => s.active)
  const presSteps = usePresentation((s) => s.steps)
  const nodeState = usePresentation((s) => s.nodeState)
  const edgeState = usePresentation((s) => s.edgeState)
  const ordered = useMemo(() => {
    const inSteps = new Set(presSteps.map((s) => s.nodeId))
    return frameFirst(nodes).map((n) => {
      const base = isContainer(n) ? { ...n, zIndex: -1000 } : n
      if (!presenting) return base
      // current / past / future untuk node yang termasuk alur; frame & node lain (code, catatan) sebagai konteks
      const cls = nodeState.get(n.id) ?? (isContainer(n) && !inSteps.has(n.id) ? 'frame' : inSteps.has(n.id) ? 'future' : 'context')
      return { ...base, className: `pres-${cls}` }
    })
  }, [nodes, presenting, presSteps, nodeState])
  const shownEdges = useMemo(
    () => (presenting ? edges.map((e) => ({ ...e, className: `pres-${edgeState.get(e.id) ?? 'future'}` })) : edges),
    [edges, presenting, edgeState],
  )
  /** posisi awal frame yang di-drag & anggotanya (anggota ikut bergeser sejauh frame-nya) */
  const groupDrag = useRef<{ frames: Map<string, { x: number; y: number }>; members: Map<string, { x: number; y: number; frame: string }> } | null>(null)

  const onDragStart = useCallback((dragged: AppNode[]) => {
    const st = useDocStore.getState()
    st.snapshot()
    const ids = new Set(dragged.map((n) => n.id))
    const frames = dragged.filter(isContainer)
    if (!frames.length) { groupDrag.current = null; return }
    const byId = new Map(st.nodes.map((n) => [n.id, n]))
    const members = new Map<string, { x: number; y: number; frame: string }>()
    for (const f of frames)
      for (const m of descendants(f.id, st.nodes)) {
        const n = byId.get(m)
        if (n && !ids.has(m) && !members.has(m)) members.set(m, { ...n.position, frame: f.id })
      }
    groupDrag.current = { frames: new Map(frames.map((f) => [f.id, { ...f.position }])), members }
  }, [])
  const onDrag = useCallback((dragged: AppNode[]) => {
    const g = groupDrag.current
    if (!g?.members.size) return
    const cur = new Map(dragged.map((n) => [n.id, n.position]))
    const st = useDocStore.getState()
    st.setGraph(st.nodes.map((n) => {
      const m = g.members.get(n.id)
      if (!m) return n
      const s0 = g.frames.get(m.frame)!, p = cur.get(m.frame) ?? s0
      return { ...n, position: { x: m.x + p.x - s0.x, y: m.y + p.y - s0.y } } as AppNode
    }), st.edges)
  }, [])
  // drop: node yang mendarat di dalam frame jadi anggotanya, yang keluar dilepas
  const onDragStop = useCallback((dragged: AppNode[]) => {
    groupDrag.current = null
    const st = useDocStore.getState()
    const next = reassignDropped(st.nodes, dragged.map((n) => n.id))
    if (next !== st.nodes) st.setGraph(next, st.edges)
  }, [])

  /** Titik tempel: kursor terakhir di kanvas, atau tengah viewport. */
  const pastePoint = useCallback(() => {
    if (pointer.current) return screenToFlowPosition(pointer.current)
    const el = document.querySelector('.react-flow')?.getBoundingClientRect()
    return el ? screenToFlowPosition({ x: el.x + el.width / 2, y: el.y + el.height / 2 }) : { x: 0, y: 0 }
  }, [screenToFlowPosition])

  // Paste: gambar dari clipboard → node gambar; URL gambar → diunduh; penanda internal → paste node
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      if (isTyping(e.target) || !e.clipboardData || usePresentation.getState().active) return
      const files = imageFiles(e.clipboardData.files)
      if (files.length) {
        e.preventDefault()
        await addImagesToCanvas(files, pastePoint())
        return
      }
      const text = e.clipboardData.getData('text/plain').trim()
      if (text.startsWith(CLIPBOARD_MARKER)) { e.preventDefault(); useDocStore.getState().paste(); return }
      // teks Mermaid (flowchart/graph/sequenceDiagram/erDiagram) atau SQL CREATE TABLE → diagram di posisi kursor
      if (detectMermaid(text) || looksLikeSql(text)) {
        e.preventDefault()
        const err = importMermaidText(text, pastePoint())
        if (err) toast(`Tidak bisa diimpor — ${err}`, 'error')
        return
      }
      // keluaran perintah `tree` → elemen struktur folder
      if (looksLikeTree(text)) {
        e.preventDefault()
        const n = makeNode({ kind: 'tree', source: text }, pastePoint())
        useDocStore.getState().addNodes([n])
        return
      }
      const html = e.clipboardData.getData('text/html')
      const src = IMAGE_URL_RE.test(text) ? text : html.match(/<img[^>]+src=["'](https?:[^"']+)["']/i)?.[1]
      if (src) {
        e.preventDefault()
        try { await addImagesToCanvas([await fetchImageUrl(src)], pastePoint()) }
        catch { toast('Tidak bisa mengambil gambar dari URL itu (diblokir CORS). Salin gambarnya langsung, bukan alamatnya.', 'error') }
        return
      }
      // clipboard kosong/teks biasa → tempel node yang disalin di aplikasi (jika ada)
      if (useDocStore.getState().clipboard) { e.preventDefault(); useDocStore.getState().paste() }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [pastePoint, importMermaidText])

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      const files = imageFiles(e.dataTransfer.files)
      if (files.length) {
        addImagesToCanvas(files, screenToFlowPosition({ x: e.clientX, y: e.clientY }))
        return
      }
      const raw = e.dataTransfer.getData(DND_MIME)
      if (!raw) return
      const spec = JSON.parse(raw) as NewNodeSpec
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY })
      const n = makeNode(spec, p)
      n.position = { x: p.x - (n.width ?? 0) / 2, y: p.y - (n.height ?? 0) / 2 }
      const st = useDocStore.getState()
      st.addNodes([n])
      st.setGraph(reassignDropped(useDocStore.getState().nodes, [n.id]), st.edges)
    },
    [screenToFlowPosition],
  )

  // Shortcut keyboard: undo/redo, copy/paste, duplicate, select all
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || usePresentation.getState().active) return
      const st = useDocStore.getState()
      const mod = e.ctrlKey || e.metaKey
      // Alt+huruf (pakai e.code supaya tetap jalan di Mac yang mengubah e.key saat Option ditekan)
      if (e.altKey && !mod) {
        const op: ArrangeOp | undefined = (e.shiftKey ? ARRANGE_KEYS_SHIFT : ARRANGE_KEYS)[e.code]
        if (op && st.nodes.filter((n) => n.selected).length > 1) { e.preventDefault(); st.arrangeSelected(op) }
        return
      }
      if (!mod) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); st.undo() }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); st.redo() }
      else if (k === 'c') st.copySelected()
      else if (k === 'd') { e.preventDefault(); st.copySelected(); st.paste() }
      else if (k === 'g' && !e.shiftKey) { e.preventDefault(); st.groupSelected() }
      else if (k === 'g' && e.shiftKey) { e.preventDefault(); st.ungroupFrames(st.nodes.filter((n) => n.selected && isFrame(n)).map((n) => n.id)) }
      else if (k === 'a') { e.preventDefault(); st.setGraph(st.nodes.map((n) => ({ ...n, selected: true }) as AppNode), st.edges) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <ReactFlow<AppNode>
      nodes={ordered}
      edges={shownEdges}
      className={presenting ? 'presenting' : undefined}
      nodesDraggable={!presenting}
      nodesConnectable={!presenting}
      elementsSelectable={!presenting}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      defaultEdgeOptions={defaultEdgeOptions}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onNodeDragStart={(_, __, ns) => onDragStart(ns)}
      onNodeDrag={(_, __, ns) => onDrag(ns)}
      onNodeDragStop={(_, __, ns) => onDragStop(ns)}
      onSelectionDragStart={(_, ns) => onDragStart(ns)}
      onSelectionDrag={(_, ns) => onDrag(ns)}
      onSelectionDragStop={(_, ns) => onDragStop(ns)}
      onDrop={presenting ? undefined : onDrop}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = e.dataTransfer.types.includes('Files') ? 'copy' : 'move' }}
      onPointerMove={(e) => { pointer.current = { x: e.clientX, y: e.clientY } }}
      onPointerLeave={() => { pointer.current = null }}
      connectionMode={ConnectionMode.Loose}
      connectionLineStyle={{ stroke: '#a78bfa', strokeWidth: 2 }}
      deleteKeyCode={presenting ? null : ['Delete', 'Backspace']}
      multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
      selectionOnDrag={tool === 'select' && !presenting}
      panOnDrag={tool === 'hand' || presenting ? true : [1, 2]}
      panOnScroll
      zoomOnPinch
      snapToGrid
      snapGrid={[8, 8]}
      minZoom={0.1}
      maxZoom={3}
      fitView
      fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
      proOptions={{ hideAttribution: true }}
      colorMode="dark"
    >
      <EdgeRoutesComputer />
      {!presenting && <EdgeToolbar />}
      {!presenting && <SelectionToolbar />}
      <Background variant={BackgroundVariant.Dots} gap={16} size={1.3} color="#2a3142" />
      {/* dinaikkan supaya tidak tertutup tombol Terminal (bottom-4 left-4 di Editor) */}
      {!presenting && <Controls position="bottom-left" showInteractive={false} className="!mb-16 !rounded-xl !border !border-line !overflow-hidden" />}
      {!presenting && <MiniMap
        position="bottom-right"
        pannable
        zoomable
        nodeColor={(n) => (n.type === 'image' ? '#64748b' : n.type === 'arrow' ? 'transparent' : n.type === 'frame' || n.type === 'swimlane' ? `${(n.data as { color: string }).color}33` : ((n.data as { color?: string }).color ?? '#7c3aed'))}
        nodeStrokeWidth={0}
        maskColor="rgba(11,15,25,0.7)"
      />}
    </ReactFlow>
  )
}
