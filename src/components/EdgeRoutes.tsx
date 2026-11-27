import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { useStore, useStoreApi } from '@xyflow/react'
import { useDocStore } from '../store/useDocStore'
import { routeEdges, type Rect, type Route, type EdgeIn } from '../lib/router'
import { edgeStyleOf } from '../types'
import { toEdgeIn } from '../lib/edgeInput'

/** Hasil routing semua edge (dibaca FloatingEdge & EdgeToolbar). */
export const useRoutes = create<{ routes: Map<string, Route> }>(() => ({ routes: new Map() }))
export const useEdgeRoute = (id: string) => useRoutes((s) => s.routes.get(id))

/**
 * Menghitung rute panah yang menghindari shape untuk SELURUH diagram sekaligus,
 * supaya port bisa disebar dan rute saling menghindar. Dijalankan paling banyak
 * sekali per frame (requestAnimationFrame) saat node digeser.
 */
export function EdgeRoutesComputer() {
  const store = useStoreApi()
  // signature posisi & ukuran node (string → re-render hanya jika berubah)
  const nodeSig = useStore((s) => {
    let sig = ''
    for (const n of s.nodeLookup.values()) {
      if (n.type === 'arrow' || !n.measured.width) continue
      const p = n.internals.positionAbsolute
      sig += `${n.id}:${Math.round(p.x)},${Math.round(p.y)},${Math.round(n.measured.width)},${Math.round(n.measured.height ?? 0)};`
    }
    return sig
  })
  const edgeSig = useDocStore((s) => s.edges.map((e) => `${e.id}:${e.source}>${e.target}:${edgeStyleOf(e.data).line}:${typeof e.label === 'string' ? e.label : ''}:${e.data?.sourceColumn ?? ''}>${e.data?.targetColumn ?? ''}:${e.data?.sourceResponse ?? ''}>${e.data?.targetResponse ?? ''}:${e.data?.waypoints?.map((p) => `${p.x},${p.y}`).join(' ') ?? ''}`).join(';'))
  // urutan kolom tabel / response API menentukan baris tempel panah
  const columnSig = useDocStore((s) => s.nodes.map((n) => (n.type === 'table' ? `${n.id}:${n.data.columns.map((c) => c.id).join(',')}` : n.type === 'api' ? `${n.id}:${n.data.responses.map((r) => r.id).join(',')}` : '')).join(';'))
  const frame = useRef(0)

  useEffect(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const rects: Rect[] = []
      for (const n of store.getState().nodeLookup.values()) {
        if (n.type === 'arrow' || !n.measured.width || !n.measured.height) continue
        const p = n.internals.positionAbsolute
        rects.push({ id: n.id, x: p.x, y: p.y, w: n.measured.width, h: n.measured.height, shape: n.type === 'shape' ? (n.data as { shape: string }).shape : n.type, passable: n.type === 'frame' || n.type === 'swimlane' })
      }
      const { edges: docEdges, nodes: docNodes } = useDocStore.getState()
      const edges: EdgeIn[] = docEdges.map((e) => toEdgeIn(e, docNodes))
      useRoutes.setState({ routes: routeEdges(rects, edges) })
    })
    return () => cancelAnimationFrame(frame.current)
  }, [nodeSig, edgeSig, columnSig, store])

  return null
}

