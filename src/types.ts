import type { Edge, Node } from '@xyflow/react'
import type Anthropic from '@anthropic-ai/sdk'

import type { ShapeKind } from '../shared/shapeKinds'
import type { SequenceData } from '../shared/sequence'
import type { Cardinality, Column, TableData } from '../shared/erd'
export type { ShapeKind, SequenceData, Cardinality, Column, TableData }
export const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'cpp', 'sql', 'html', 'css', 'json'] as const
export type Lang = (typeof LANGUAGES)[number]

export type ShapeData = { shape: ShapeKind; label: string; color: string }
export type CodeData = { title: string; code: string; language: Lang; color: string }
export type TextData = { text: string; color: string; fontSize: number }
export type StickyData = { text: string; color: string }
export type ImageData = { imageId: string; name: string; radius: number }
/** Frame/grup: kotak berjudul; `members` = id node anggota langsung (boleh frame lain → bersarang). */
export type FrameData = { title: string; color: string; members: string[] }
/** Swimlane (pool): lajur berurutan; `size` = tebal lajur (lajur terakhir mengisi sisa), `members` = node di lajur itu. */
export type Lane = { id: string; label: string; size: number; members: string[] }
/** Struktur folder: pohon folder/file dari teks berindentasi (lihat lib/fileTree). */
export type TreeData = { title: string; source: string; color: string }
/** API contract: satu endpoint HTTP. `headers`/`query` = baris "Key: value  # catatan"; body = teks (biasanya JSON). */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'
export type ApiResponse = { id: string; status: number; description: string; body: string }
export type ApiData = { title: string; method: HttpMethod; url: string; description: string; headers: string; query: string; body: string; responses: ApiResponse[]; color: string }
export type SwimlaneData = { title: string; color: string; orientation: 'horizontal' | 'vertical'; lanes: Lane[] }

/** Gaya garis/panah — dipakai edge (edge.data) dan node panah bebas. */
export type LineKind = 'step' | 'straight' | 'curve'
export type ArrowHead = 'end' | 'both' | 'none'
export type EdgeStyle = { line: LineKind; dashed: boolean; arrow: ArrowHead; color: string; animated: boolean }
export const DEFAULT_EDGE_STYLE: EdgeStyle = { line: 'step', dashed: false, arrow: 'end', color: '#8b93a7', animated: false }
export const edgeStyleOf = (data: unknown): EdgeStyle => ({ ...DEFAULT_EDGE_STYLE, ...((data as Partial<EdgeStyle>) ?? {}) })

/** Panah bebas: titik ujung relatif terhadap posisi node. */
export type ArrowData = EdgeStyle & { x1: number; y1: number; x2: number; y2: number }

export type ShapeNodeT = Node<ShapeData, 'shape'>
export type CodeNodeT = Node<CodeData, 'code'>
export type TextNodeT = Node<TextData, 'text'>
export type StickyNodeT = Node<StickyData, 'sticky'>
export type ImageNodeT = Node<ImageData, 'image'>
export type ArrowNodeT = Node<ArrowData, 'arrow'>
export type SequenceNodeT = Node<SequenceData, 'sequence'>
export type FrameNodeT = Node<FrameData, 'frame'>
export type SwimlaneNodeT = Node<SwimlaneData, 'swimlane'>
export type TableNodeT = Node<TableData, 'table'>
export type TreeNodeT = Node<TreeData, 'tree'>
export type ApiNodeT = Node<ApiData, 'api'>
export type AppNode = ShapeNodeT | CodeNodeT | TextNodeT | StickyNodeT | ImageNodeT | ArrowNodeT | SequenceNodeT | FrameNodeT | SwimlaneNodeT | TableNodeT | TreeNodeT | ApiNodeT
/** Relasi ERD pada edge: kardinalitas + (opsional) kolom yang dihubungkan (FK → PK). */
export type RelationData = { relation?: Cardinality; sourceColumn?: string; targetColumn?: string; optional?: boolean }
export type AppEdge = Edge<Partial<EdgeStyle> & RelationData>

export type ToolActivity = { id: string; name: string; summary: string; ok: boolean | null }
export type ChatItem =
  | { id: string; role: 'user'; text: string; images?: string[] }
  | { id: string; role: 'assistant'; text: string; thinking: string; tools: ToolActivity[]; error?: string; done: boolean }

export type ChatState = { api: Anthropic.Beta.BetaMessageParam[]; items: ChatItem[] }

/** `canvas` = desain di editor kanvas; `text` = dokumen tulisan (markdown). Dokumen lama tanpa `kind` = canvas. */
export type DocKind = 'canvas' | 'text'

export type Doc = {
  id: string
  name: string
  nodes: AppNode[]
  edges: AppEdge[]
  updatedAt: number
  kind?: DocKind
  /** project pemilik file */
  projectId?: string
  /** folder induk di dalam project; null/undefined = root project */
  folderId?: string | null
  /** isi doc `text`: HTML editor (format 'html') atau markdown lama (format kosong, dikonversi saat dibuka) */
  content?: string
  format?: 'html'
}

/** Project = ruang kerja berisi pohon folder + file (Editor kanvas / Doc). */
export type Project = { id: string; name: string; updatedAt: number }
/** Folder di dalam project; bersarang lewat `parentId` (null = root project). */
export type Folder = { id: string; name: string; projectId: string; parentId: string | null; updatedAt: number }
/** Lokasi di pohon project: folder `null` = root project. */
export type Loc = { projectId: string; folderId: string | null }

export const COLORS = ['#7c3aed', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#64748b'] as const
export const STICKY_COLORS = ['#fde68a', '#fbcfe8', '#bbf7d0', '#bfdbfe', '#ddd6fe'] as const
