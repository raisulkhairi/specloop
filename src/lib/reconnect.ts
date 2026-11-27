/**
 * Memindahkan ujung panah yang sudah tersambung ke elemen lain (seret titik di ujung panah terpilih).
 * Murni (tanpa React/store) supaya bisa diuji.
 */
import { Position } from '@xyflow/react'
import type { AppEdge, AppNode } from '../types'
import { nodeSize } from './nodeFactory'
import { isContainer } from './frames'

export type End = 'source' | 'target'
/** titik sambung khusus yang dikenai saat dilepas: kolom tabel ERD atau response API contract */
export type Port = { column?: string; response?: string }

/** Elemen yang bisa menjadi ujung panah (punya titik sambung). Swimlane = wadah lajur, bukan tujuan panah. */
export const connectable = (n: AppNode) => n.type !== 'arrow' && n.type !== 'comment' && n.type !== 'swimlane'

/**
 * Elemen di titik `p` (koordinat kanvas) yang bisa disambung panah. Elemen biasa didahulukan daripada frame
 * supaya melepas di dalam frame menyambung ke elemennya. Swimlane, panah bebas & komentar diabaikan
 * (melepas di area kosong lajur = batal, bukan menyambung ke pool).
 */
export function nodeAtPoint(nodes: AppNode[], p: { x: number; y: number }, exclude: string[] = []): AppNode | null {
  const hit = (n: AppNode) => {
    const { width, height } = nodeSize(n)
    return p.x >= n.position.x && p.x <= n.position.x + width && p.y >= n.position.y && p.y <= n.position.y + height
  }
  const candidates = nodes.filter((n) => connectable(n) && !exclude.includes(n.id) && hit(n))
  // node terakhir = paling atas; elemen biasa sebelum container
  return [...candidates].reverse().sort((a, b) => Number(isContainer(a)) - Number(isContainer(b)))[0] ?? null
}

/** `col:<id>:l` → { column }, `res:<id>:r` → { response } */
export function portFromHandle(handleId: string | null | undefined): Port {
  const col = handleId?.match(/^col:(.+):[lr]$/)?.[1]
  if (col) return { column: col }
  const res = handleId?.match(/^res:(.+):[lr]$/)?.[1]
  return res ? { response: res } : {}
}

/**
 * Pindahkan ujung `end` panah `edgeId` ke node `nodeId`. Mengembalikan daftar edge baru,
 * atau alasan penolakan (ke ujung lainnya sendiri, relasi ERD ke bukan tabel, node tidak ada, tidak berubah).
 */
export function reconnectEdge(
  edges: AppEdge[], nodes: AppNode[], edgeId: string, end: End, nodeId: string, port: Port = {},
): { edges: AppEdge[] } | { error: string } {
  const e = edges.find((x) => x.id === edgeId)
  const n = nodes.find((x) => x.id === nodeId)
  if (!e || !n) return { error: 'Elemen tidak ditemukan' }
  if (!connectable(n)) return { error: 'Elemen ini tidak bisa disambung panah' }
  const other = end === 'source' ? e.target : e.source
  if (nodeId === other) return { error: 'Panah tidak bisa menyambung ke elemen yang sama di kedua ujungnya' }
  if (e.data?.relation && n.type !== 'table') return { error: 'Relasi ERD hanya bisa disambungkan ke tabel' }

  const colKey = end === 'source' ? 'sourceColumn' : 'targetColumn'
  const resKey = end === 'source' ? 'sourceResponse' : 'targetResponse'
  const column = n.type === 'table' ? port.column : undefined
  const response = n.type === 'api' ? port.response : undefined
  const data = { ...e.data }
  delete data[colKey]; delete data[resKey]
  delete data.waypoints // titik belok manual dibuat untuk sambungan lama
  if (column) data[colKey] = column
  if (response) data[resKey] = response

  const same = e[end] === nodeId && e.data?.[colKey] === data[colKey] && e.data?.[resKey] === data[resKey]
  if (same) return { error: '' }
  // handle id lama tidak berlaku lagi untuk node baru
  const handleKey = end === 'source' ? 'sourceHandle' : 'targetHandle'
  const next: AppEdge = { ...e, [end]: nodeId, [handleKey]: null, data }
  return { edges: edges.map((x) => (x.id === edgeId ? next : x)) }
}

type Pt = { x: number; y: number }
/**
 * Titik tempel pratinjau di sisi `box` yang menghadap titik `from` (seperti panah floating),
 * beserta arah sisinya untuk menggambar garis siku / lengkung yang benar.
 */
export function sidePoint(box: { x: number; y: number; width: number; height: number }, from: Pt): Pt & { pos: Position } {
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  const dx = from.x - cx, dy = from.y - cy
  // dinormalisasi dengan ukuran kotak supaya kotak lebar tidak selalu memilih sisi atas/bawah
  if (Math.abs(dx) / Math.max(1, box.width) >= Math.abs(dy) / Math.max(1, box.height)) {
    return dx >= 0 ? { x: box.x + box.width, y: cy, pos: Position.Right } : { x: box.x, y: cy, pos: Position.Left }
  }
  return dy >= 0 ? { x: cx, y: box.y + box.height, pos: Position.Bottom } : { x: cx, y: box.y, pos: Position.Top }
}
