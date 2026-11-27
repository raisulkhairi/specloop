import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { addEdge, applyEdgeChanges, applyNodeChanges, type Connection, type EdgeChange, type NodeChange } from '@xyflow/react'
import type { AppEdge, AppNode, Doc, EdgeStyle, Folder, Loc, Project, TreeData, ApiData } from '../types'
import { DEFAULT_EDGE_STYLE } from '../types'
import { uid } from '../lib/id'
import { TEMPLATES, type TemplateId } from '../templates'
import { sequenceSize, type SequenceData } from '../../shared/sequence'
import { groupNodes, isFrame, remapMembers, ungroup } from '../lib/frames'
import { arrange, type ArrangeOp } from '../lib/align'
import { tableSize, type TableData } from '../../shared/erd'
import { RELATION_STYLE } from '../lib/erdCanvas'
import { nodeSize } from '../lib/nodeFactory'
import { adoptOrphans, canMoveFolder, descendantFolderIds } from '../lib/folders'
import { treeSize } from '../lib/fileTree'
import { apiSize, responseFromHandle } from '../lib/apiContract'
import { pruneRefs, removeNodes } from '../lib/integrity'
import { stripLegacyAi } from '../lib/legacy'
import { followTargets } from '../lib/comments'

// Rename Canva Flow → Syntext: salin data localStorage lama sekali agar dokumen tidak hilang
const STORAGE_KEY = 'syntext'

/**
 * React Flow memanggil onNodesChange & onEdgesChange berurutan untuk satu kali Delete;
 * snapshot hanya sekali per tugas supaya satu penghapusan = satu langkah undo.
 */
let snapshotTaken = false
function snapshotOnce(snapshot: () => void) {
  if (snapshotTaken) return
  snapshot()
  snapshotTaken = true
  queueMicrotask(() => { snapshotTaken = false })
}
const LEGACY_STORAGE_KEY = 'canva-flow'
if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === null) {
  const legacy = localStorage.getItem(LEGACY_STORAGE_KEY)
  if (legacy !== null) localStorage.setItem(STORAGE_KEY, legacy)
}

type Snap = { nodes: AppNode[]; edges: AppEdge[] }
const MAX_HISTORY = 100
export const CLIPBOARD_MARKER = 'syntext:nodes'

export const edgeDefaults = { type: 'floating' } as const

type State = {
  docs: Record<string, Doc>
  folders: Record<string, Folder>
  projects: Record<string, Project>
  currentId: string | null
  nodes: AppNode[]
  edges: AppEdge[]
  past: Snap[]
  future: Snap[]
  clipboard: Snap | null
  /** gaya panah untuk koneksi baru (dipilih dari tile "Garis & panah") */
  connectorStyle: EdgeStyle
  setConnectorStyle: (s: Partial<EdgeStyle>) => void
  updateEdgeData: (id: string, patch: Partial<EdgeStyle>) => void
  /** ubah panah bebas menjadi edge antara dua node (satu langkah undo diambil pemanggil) */
  convertArrowToEdge: (arrowId: string, source: string, target: string) => void

  /** project baru, default berisi satu folder dengan satu file Editor di dalamnya */
  createProject: (opts?: { name?: string; template?: TemplateId; docName?: string; /** tanpa file Editor default */ empty?: boolean }) => { projectId: string; folderId: string; docId: string }
  renameProject: (id: string, name: string) => void
  /** hapus project beserta semua folder & file di dalamnya */
  deleteProject: (id: string) => void
  createDoc: (template: TemplateId | undefined, name: string | undefined, loc: Loc) => string
  /** dokumen tulisan (markdown) baru */
  createTextDoc: (loc: Loc, name?: string) => string
  /** simpan isi doc teks sebagai HTML editor */
  updateTextDoc: (id: string, content: string) => void
  moveDoc: (id: string, folderId: string | null) => void
  createFolder: (name: string, loc: Loc) => string
  renameFolder: (id: string, name: string) => void
  /** pindahkan folder; ditolak bila target = dirinya / turunannya */
  moveFolder: (id: string, parentId: string | null) => boolean
  /** hapus folder beserta semua subfolder & file di dalamnya */
  deleteFolder: (id: string) => void
  openDoc: (id: string) => void
  saveCurrent: () => void
  closeDoc: () => void
  deleteDoc: (id: string) => void
  renameDoc: (id: string, name: string) => void
  /** tanpa `loc`: masuk ke folder file yang sedang dibuka */
  importDoc: (doc: Pick<Doc, 'name' | 'nodes' | 'edges'>, loc?: Loc) => string

  snapshot: () => void
  undo: () => void
  redo: () => void

  onNodesChange: (changes: NodeChange<AppNode>[]) => void
  onEdgesChange: (changes: EdgeChange<AppEdge>[]) => void
  onConnect: (c: Connection) => void
  setGraph: (nodes: AppNode[], edges: AppEdge[]) => void
  addNodes: (nodes: AppNode[]) => void
  updateNodeData: (id: string, patch: Record<string, unknown>) => void
  /** ganti isi sequence diagram (1 langkah undo) + sesuaikan ukuran node */
  updateSequence: (id: string, data: SequenceData, snapshot?: boolean) => void
  /** ganti isi tabel ERD; tinggi node mengikuti jumlah kolom */
  updateTable: (id: string, data: TableData, snapshot?: boolean) => void
  /** ubah data struktur folder; tinggi node ikut jumlah baris */
  /** ubah API contract; tinggi node ikut isinya */
  updateApi: (id: string, patch: Partial<ApiData>, snapshot?: boolean) => void
  updateTree: (id: string, patch: Partial<TreeData>, snapshot?: boolean) => void
  /** hapus kolom tabel beserta relasi yang menempel padanya (1 langkah undo) */
  removeTableColumn: (id: string, columnId: string) => void
  updateEdgeLabel: (id: string, label: string) => void
  /** bungkus node terpilih dalam frame baru (Ctrl+G); mengembalikan id frame */
  groupSelected: () => string | null
  /** hapus frame tanpa menghapus isinya (Ctrl+Shift+G) */
  ungroupFrames: (ids: string[]) => void
  /** align / distribute node terpilih (1 langkah undo) */
  arrangeSelected: (op: ArrangeOp) => void
  deleteSelected: () => void
  copySelected: () => void
  paste: () => void
  duplicateNode: (id: string) => void
  bringToFront: (id: string) => void
}

const clone = <T,>(v: T): T => structuredClone(v)

export const useDocStore = create<State>()(
  persist(
    (set, get) => ({
      docs: {},
      folders: {},
      projects: {},
      currentId: null,
      nodes: [],
      edges: [],
      past: [],
      future: [],
      clipboard: null,
      connectorStyle: DEFAULT_EDGE_STYLE,
      setConnectorStyle: (patch) => set((s) => ({ connectorStyle: { ...s.connectorStyle, ...patch } })),
      updateEdgeData: (id, patch) => set((s) => ({ edges: s.edges.map((e) => (e.id === id ? { ...e, data: { ...DEFAULT_EDGE_STYLE, ...e.data, ...patch } } : e)) })),
      convertArrowToEdge: (arrowId, source, target) => set((s) => {
        const arrow = s.nodes.find((n) => n.id === arrowId)
        if (!arrow || arrow.type !== 'arrow') return {}
        const { x1: _a, y1: _b, x2: _c, y2: _d, ...style } = arrow.data
        return {
          nodes: s.nodes.filter((n) => n.id !== arrowId),
          edges: [...s.edges, { id: uid('e'), source, target, type: 'floating', data: style, selected: true }],
        }
      }),

      createProject: ({ name, template = 'blank', docName, empty } = {}) => {
        const projectId = uid('prj'), now = Date.now()
        const project: Project = { id: projectId, name: name?.trim() || 'Project tanpa judul', updatedAt: now }
        set((s) => ({ projects: { ...s.projects, [projectId]: project } }))
        const folderId = get().createFolder('Folder 1', { projectId, folderId: null })
        const docId = empty ? '' : get().createDoc(template, docName, { projectId, folderId })
        return { projectId, folderId, docId }
      },
      renameProject: (id, name) => set((s) => (s.projects[id] ? { projects: { ...s.projects, [id]: { ...s.projects[id], name, updatedAt: Date.now() } } } : {})),
      deleteProject: (id) => set((s) => {
        const projects = { ...s.projects }, folders = { ...s.folders }, docs = { ...s.docs }
        delete projects[id]
        for (const f of Object.values(s.folders)) if (f.projectId === id) delete folders[f.id]
        for (const d of Object.values(s.docs)) if (d.projectId === id) delete docs[d.id]
        return { projects, folders, docs }
      }),
      createDoc: (template = 'blank', name, { projectId, folderId }) => {
        const t = TEMPLATES[template]
        const id = uid('doc')
        const doc: Doc = { id, kind: 'canvas', projectId, folderId, name: name?.trim() || t.docName, nodes: clone(t.nodes), edges: clone(t.edges), updatedAt: Date.now() }
        set((s) => ({ docs: { ...s.docs, [id]: doc } }))
        return id
      },
      createTextDoc: ({ projectId, folderId }, name) => {
        const id = uid('doc')
        const doc: Doc = { id, kind: 'text', projectId, folderId, name: name?.trim() || 'Dokumen tanpa judul', nodes: [], edges: [], content: '', format: 'html', updatedAt: Date.now() }
        set((s) => ({ docs: { ...s.docs, [id]: doc } }))
        return id
      },
      updateTextDoc: (id, content) => set((s) => (s.docs[id] ? { docs: { ...s.docs, [id]: { ...s.docs[id], content, format: 'html', updatedAt: Date.now() } } } : {})),
      moveDoc: (id, folderId) => set((s) => (s.docs[id] ? { docs: { ...s.docs, [id]: { ...s.docs[id], folderId } } } : {})),
      createFolder: (name, { projectId, folderId }) => {
        const id = uid('fld')
        set((s) => ({ folders: { ...s.folders, [id]: { id, name: name.trim() || 'Folder baru', projectId, parentId: folderId, updatedAt: Date.now() } } }))
        return id
      },
      renameFolder: (id, name) => set((s) => (s.folders[id] ? { folders: { ...s.folders, [id]: { ...s.folders[id], name, updatedAt: Date.now() } } } : {})),
      moveFolder: (id, parentId) => {
        const { folders } = get()
        if (!canMoveFolder(folders, id, parentId)) return false
        if (parentId && folders[parentId].projectId !== folders[id].projectId) return false
        set((s) => ({ folders: { ...s.folders, [id]: { ...s.folders[id], parentId, updatedAt: Date.now() } } }))
        return true
      },
      deleteFolder: (id) => set((s) => {
        const gone = descendantFolderIds(s.folders, id)
        const folders = { ...s.folders }, docs = { ...s.docs }
        for (const fid of gone) delete folders[fid]
        for (const d of Object.values(s.docs)) {
          if (d.folderId && gone.has(d.folderId)) delete docs[d.id]
        }
        return { folders, docs }
      }),
      importDoc: ({ name, nodes, edges }, loc) => {
        const cur = get().currentId ? get().docs[get().currentId!] : undefined
        const where = loc ?? (cur?.projectId ? { projectId: cur.projectId, folderId: cur.folderId ?? null } : get().createProject({ name, empty: true }))
        const id = uid('doc')
        set((s) => ({ docs: { ...s.docs, [id]: { id, kind: 'canvas', projectId: where.projectId, folderId: where.folderId, name, nodes, edges, updatedAt: Date.now() } } }))
        return id
      },
      openDoc: (id) => {
        const d = get().docs[id]
        if (!d) return
        // dokumen lama mungkin menyimpan id yang sudah tidak ada → dibersihkan saat dibuka
        // (juga: komentar yang terlanjur jauh dari elemennya didekatkan, sisa fitur AI dibuang)
        const r = pruneRefs(stripLegacyAi(clone(d.nodes)), clone(d.edges))
        set({ currentId: id, nodes: followTargets(r.nodes, r.nodes), edges: r.edges, past: [], future: [] })
      },
      saveCurrent: () => {
        const { currentId, docs, nodes, edges } = get()
        if (!currentId || !docs[currentId]) return
        // simpan tanpa state sementara (selected/dragging/measured) supaya ringkas
        const strip = <T extends { selected?: boolean; dragging?: boolean }>(x: T) => {
          const { selected: _s, dragging: _d, ...rest } = x
          return rest as T
        }
        set({ docs: { ...docs, [currentId]: { ...docs[currentId], nodes: nodes.map(strip), edges: edges.map(strip), updatedAt: Date.now() } } })
      },
      closeDoc: () => {
        get().saveCurrent()
        set({ currentId: null, nodes: [], edges: [], past: [], future: [] })
      },
      deleteDoc: (id) => {
        set((s) => {
          const docs = { ...s.docs }
          delete docs[id]
          return { docs }
        })
      },
      renameDoc: (id, name) => set((s) => (s.docs[id] ? { docs: { ...s.docs, [id]: { ...s.docs[id], name, updatedAt: Date.now() } } } : {})),

      snapshot: () => set((s) => ({ past: [...s.past.slice(-MAX_HISTORY + 1), { nodes: clone(s.nodes), edges: clone(s.edges) }], future: [] })),
      undo: () => set((s) => {
        const prev = s.past.at(-1)
        if (!prev) return {}
        return { past: s.past.slice(0, -1), future: [{ nodes: s.nodes, edges: s.edges }, ...s.future], nodes: prev.nodes, edges: prev.edges }
      }),
      redo: () => set((s) => {
        const next = s.future[0]
        if (!next) return {}
        return { future: s.future.slice(1), past: [...s.past, { nodes: s.nodes, edges: s.edges }], nodes: next.nodes, edges: next.edges }
      }),

      onNodesChange: (changes) => {
        const removed = changes.flatMap((c) => (c.type === 'remove' ? [c.id] : []))
        if (removed.length) {
          // Delete/Backspace: hapus lewat removeNodes supaya id-nya juga keluar dari lajur/frame/komentar/edge
          snapshotOnce(get().snapshot)
          const rest = changes.filter((c) => c.type !== 'remove')
          set((s) => removeNodes(applyNodeChanges(rest, s.nodes), s.edges, removed))
          return
        }
        // komentar ikut bergeser bersama elemen yang dikomentari & tidak bisa diseret jauh darinya
        set((s) => ({ nodes: followTargets(s.nodes, applyNodeChanges(changes, s.nodes)) }))
      },
      onEdgesChange: (changes) => {
        // edge yang sudah ikut terhapus bersama node-nya tidak perlu snapshot lagi
        const ids = new Set(get().edges.map((e) => e.id))
        if (changes.some((c) => c.type === 'remove' && ids.has(c.id))) snapshotOnce(get().snapshot)
        set((s) => ({ edges: applyEdgeChanges(changes, s.edges) }))
      },
      onConnect: (c) => {
        get().snapshot()
        const nodes = get().nodes
        const src = nodes.find((n) => n.id === c.source), tgt = nodes.find((n) => n.id === c.target)
        if (src?.type === 'table' && tgt?.type === 'table') {
          // relasi ERD: titik di baris kolom → kolom; ditarik dari PK ke kolom biasa → dibalik jadi FK → PK
          const col = (h?: string | null) => h?.match(/^col:(.+):[lr]$/)?.[1]
          let [s, t, sc, tc] = [src, tgt, col(c.sourceHandle), col(c.targetHandle)]
          const isPk = (n: typeof src, id?: string) => !!id && n.data.columns.some((x) => x.id === id && x.pk)
          if (isPk(s, sc) && !isPk(t, tc) && tc) [s, t, sc, tc] = [t, s, tc, sc]
          const edge: AppEdge = {
            id: uid('e'), source: s.id, target: t.id, ...edgeDefaults,
            data: { ...RELATION_STYLE, relation: 'n-1', ...(sc ? { sourceColumn: sc } : {}), ...(tc ? { targetColumn: tc } : {}) },
          }
          set((st) => ({
            edges: [...st.edges, edge],
            // kolom sumber relasi otomatis ditandai FK
            nodes: sc ? st.nodes.map((n) => (n.id === s.id && n.type === 'table' ? ({ ...n, data: { ...n.data, columns: n.data.columns.map((x) => (x.id === sc && !x.pk ? { ...x, fk: true } : x)) } } as AppNode) : n)) : st.nodes,
          }))
          return
        }
        // titik sambung per response API contract → panah menempel di baris response itu
        const sr = src?.type === 'api' ? responseFromHandle(c.sourceHandle) : undefined
        const tr = tgt?.type === 'api' ? responseFromHandle(c.targetHandle) : undefined
        set((s) => ({ edges: addEdge({ ...c, ...edgeDefaults, id: uid('e'), data: { ...s.connectorStyle, ...(sr ? { sourceResponse: sr } : {}), ...(tr ? { targetResponse: tr } : {}) } }, s.edges) }))
      },
      // semua perubahan graf lewat sini → referensi ke node yang tidak ada dibersihkan
      setGraph: (nodes, edges) => set((s) => { const r = pruneRefs(nodes, edges); return { edges: r.edges, nodes: followTargets(s.nodes, r.nodes) } }),
      addNodes: (nodes) => {
        get().snapshot()
        set((s) => ({
          nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), ...nodes.map((n) => ({ ...n, selected: true }))],
        }))
      },
      updateNodeData: (id, patch) => set((s) => ({
        nodes: s.nodes.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...patch } } as AppNode) : n)),
      })),
      updateSequence: (id, data, snap = true) => {
        if (snap) get().snapshot()
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id && n.type === 'sequence' ? { ...n, ...sequenceSize(data), data } : n)),
        }))
      },
      groupSelected: () => {
        const { nodes } = get()
        const ids = nodes.filter((n) => n.selected).map((n) => n.id)
        if (!ids.length) return null
        const r = groupNodes(nodes, ids)
        if (!r) return null
        get().snapshot()
        set({ nodes: r.nodes.map((n) => ({ ...n, selected: n.id === r.frame.id }) as AppNode) })
        return r.frame.id
      },
      arrangeSelected: (op) => {
        const { nodes } = get()
        const next = arrange(nodes, nodes.filter((n) => n.selected).map((n) => n.id), op)
        if (next === nodes) return
        get().snapshot()
        set({ nodes: next })
      },
      ungroupFrames: (ids) => {
        if (!ids.length) return
        get().snapshot()
        set((s) => ({ nodes: ungroup(s.nodes, ids) }))
      },
      updateApi: (id, patch, snap = true) => {
        if (snap) get().snapshot()
        set((s) => ({
          nodes: s.nodes.map((n) => {
            if (n.id !== id || n.type !== 'api') return n
            const data = { ...n.data, ...patch }
            return { ...n, ...apiSize(data, nodeSize(n).width), data }
          }),
          // response dihapus → panah yang menempel padanya ikut dihapus
          edges: patch.responses ? s.edges.filter((e) => {
            const ids = new Set(patch.responses!.map((r) => r.id))
            return !((e.source === id && e.data?.sourceResponse && !ids.has(e.data.sourceResponse)) || (e.target === id && e.data?.targetResponse && !ids.has(e.data.targetResponse)))
          }) : s.edges,
        }))
      },
      updateTree: (id, patch, snap = true) => {
        if (snap) get().snapshot()
        set((s) => ({
          nodes: s.nodes.map((n) => {
            if (n.id !== id || n.type !== 'tree') return n
            const data = { ...n.data, ...patch }
            return { ...n, ...treeSize(data.source, nodeSize(n).width), data }
          }),
        }))
      },
      updateTable: (id, data, snap = true) => {
        if (snap) get().snapshot()
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id && n.type === 'table' ? ({ ...n, ...tableSize(data, nodeSize(n).width), data } as AppNode) : n)),
        }))
      },
      removeTableColumn: (id, columnId) => {
        const n = get().nodes.find((x) => x.id === id)
        if (!n || n.type !== 'table') return
        get().snapshot()
        const data = { ...n.data, columns: n.data.columns.filter((c) => c.id !== columnId) }
        set((s) => ({
          nodes: s.nodes.map((x) => (x.id === id ? ({ ...x, ...tableSize(data, nodeSize(x).width), data } as AppNode) : x)),
          edges: s.edges.filter((e) => !((e.source === id && e.data?.sourceColumn === columnId) || (e.target === id && e.data?.targetColumn === columnId))),
        }))
      },
      updateEdgeLabel: (id, label) => set((s) => ({ edges: s.edges.map((e) => (e.id === id ? { ...e, label } : e)) })),
      deleteSelected: () => {
        const { nodes, edges } = get()
        const ids = new Set(nodes.filter((n) => n.selected).map((n) => n.id))
        if (!ids.size && !edges.some((e) => e.selected)) return
        get().snapshot()
        set(removeNodes(nodes, edges.filter((e) => !e.selected), ids))
      },
      copySelected: () => {
        const { nodes, edges } = get()
        const sel = nodes.filter((n) => n.selected)
        if (!sel.length) return
        const ids = new Set(sel.map((n) => n.id))
        set({ clipboard: clone({ nodes: sel, edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)) }) })
        // tandai clipboard sistem supaya Ctrl+V tidak menempelkan gambar lama dari OS
        navigator.clipboard?.writeText(`${CLIPBOARD_MARKER}:${Date.now()}`).catch(() => {})
      },
      paste: () => {
        const cb = get().clipboard
        if (!cb) return
        get().snapshot()
        const map = new Map(cb.nodes.map((n) => [n.id, uid()]))
        const nodes = remapMembers(cb.nodes.map((n) => ({ ...clone(n), id: map.get(n.id)!, position: { x: n.position.x + 40, y: n.position.y + 40 }, selected: true }) as AppNode), map)
        // titik belok manual ikut bergeser bersama node-nya
        const shift = (e: AppEdge): AppEdge => (e.data?.waypoints ? { ...e, data: { ...e.data, waypoints: e.data.waypoints.map((p) => ({ x: p.x + 40, y: p.y + 40 })) } } : e)
        const edges = cb.edges.map((e) => shift({ ...clone(e), id: uid('e'), source: map.get(e.source)!, target: map.get(e.target)!, selected: false }))
        set((s) => ({
          nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), ...nodes],
          edges: [...s.edges, ...edges],
          clipboard: { nodes: nodes.map((n) => ({ ...n, selected: false })), edges }, // paste berikutnya bergeser lagi
        }))
      },
      duplicateNode: (id) => {
        const n = get().nodes.find((x) => x.id === id)
        if (!n) return
        const copy = { ...clone(n), id: uid(), position: { x: n.position.x + 40, y: n.position.y + 40 } } as AppNode
        // duplikat frame/swimlane = container kosong (anggota tetap milik yang asli)
        get().addNodes([isFrame(copy) ? { ...copy, data: { ...copy.data, members: [] } } : copy.type === 'swimlane' ? { ...copy, data: { ...copy.data, lanes: copy.data.lanes.map((l) => ({ ...l, members: [] })) } } : copy])
      },
      bringToFront: (id) => set((s) => {
        const n = s.nodes.find((x) => x.id === id)
        return n ? { nodes: [...s.nodes.filter((x) => x.id !== id), n] } : {}
      }),
    }),
    {
      name: STORAGE_KEY,
      version: 4,
      partialize: (s) => ({ docs: s.docs, folders: s.folders, projects: s.projects }),
      migrate: (persisted, version) => {
        const p = persisted as { docs?: Record<string, Doc & { chat?: unknown }>; folders?: Record<string, Folder>; projects?: Record<string, Project> }
        // v1 menyimpan riwayat chat agent (fitur yang sudah dihapus) di dalam dokumen → buang
        if (version < 2 && p?.docs) for (const d of Object.values(p.docs)) delete d.chat
        // v3: folder bersarang + doc teks
        if (version < 3 && p) p.folders ??= {}
        // v4: semua folder & file berada di dalam project → yang lama dikumpulkan ke satu project
        if (version < 4 && p) Object.assign(p, adoptOrphans({ docs: p.docs ?? {}, folders: p.folders ?? {}, projects: p.projects ?? {} }, uid('prj')))
        return p as { docs: Record<string, Doc>; folders: Record<string, Folder>; projects: Record<string, Project> }
      },
    },
  ),
)
