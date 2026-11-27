import { useRef, useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { Code2, ImagePlus, MessageSquare, Search, StickyNote } from 'lucide-react'
import { DEFAULT_TREE_COLOR } from '../lib/fileTree'
import { makeNode, type NewNodeSpec } from '../lib/nodeFactory'
import { useDocStore } from '../store/useDocStore'
import { DND_MIME } from './Canvas'
import type { EdgeStyle } from '../types'
import { SHAPES, SHAPE_KINDS } from '../../shared/shapeKinds'
import { ShapeSvg } from '../lib/ShapeSvg'
import { addImagesToCanvas, imageFiles } from '../lib/insertImages'
import { SequencePreview } from '../lib/SequencePreview'

type Tile = { spec: NewNodeSpec; name: string; preview: React.ReactNode }

/** Tile shape flowchart dari definisi terpusat (shared/shapeKinds.ts). Hanya bentuk dasar yang ditampilkan;
 * bentuk lanjutan tetap bisa dirender (dokumen lama, import Mermaid) tapi tidak ditawarkan di UI. */
const shapeTiles = (group: 'basic'): Tile[] =>
  SHAPE_KINDS.filter((k) => SHAPES[k].group === group).map((k) => {
    const d = SHAPES[k]
    const scale = Math.min(58 / d.width, 34 / d.height)
    return { spec: { kind: 'shape', shape: k }, name: d.label, preview: <ShapeSvg kind={k} color={d.color} width={d.width * scale} height={d.height * scale} strokeWidth={1.6} /> }
  })

const SEQUENCE_TILES: Tile[] = [
  { spec: { kind: 'sequence' }, name: 'Sequence diagram', preview: <SequencePreview cols={3} /> },
  { spec: { kind: 'sequence', source: 'participant A\nparticipant B\nA->>B: pesan\nB-->>A: respons' }, name: 'Sequence kosong', preview: <SequencePreview cols={2} /> },
]

const lanePreview = (vertical: boolean) => (
  <svg width="58" height="36" viewBox="0 0 58 36">
    <rect x="1" y="1" width="56" height="34" rx="4" fill="#3b82f61a" stroke="#3b82f6" strokeOpacity=".8" />
    <rect x="1" y="1" width="56" height="7" rx="3" fill="#3b82f64d" />
    {vertical
      ? <><line x1="19.7" x2="19.7" y1="8" y2="35" stroke="#3b82f6" strokeOpacity=".6" /><line x1="38.3" x2="38.3" y1="8" y2="35" stroke="#3b82f6" strokeOpacity=".6" /><rect x="1" y="8" width="56" height="5" fill="#3b82f633" /></>
      : <><line x1="1" x2="57" y1="17" y2="17" stroke="#3b82f6" strokeOpacity=".6" /><line x1="1" x2="57" y1="26" y2="26" stroke="#3b82f6" strokeOpacity=".6" /><rect x="1" y="8" width="7" height="27" fill="#3b82f633" /></>}
  </svg>
)
const TABLE_TILES: Tile[] = [
  {
    spec: { kind: 'table' }, name: 'Tabel',
    preview: (
      <svg width="58" height="36" viewBox="0 0 58 36">
        <rect x="1" y="1" width="56" height="34" rx="4" fill="#141823" stroke="#06b6d4" strokeOpacity=".8" />
        <rect x="1" y="1" width="56" height="9" rx="3" fill="#06b6d44d" />
        <circle cx="7" cy="16" r="2" fill="none" stroke="#f59e0b" /><rect x="12" y="14.5" width="18" height="3" rx="1.5" fill="#dfe2f1" opacity=".8" /><rect x="40" y="14.5" width="12" height="3" rx="1.5" fill="#958da1" />
        <rect x="12" y="22" width="22" height="3" rx="1.5" fill="#dfe2f1" opacity=".6" /><rect x="40" y="22" width="12" height="3" rx="1.5" fill="#958da1" />
        <rect x="12" y="29" width="15" height="3" rx="1.5" fill="#dfe2f1" opacity=".6" /><rect x="40" y="29" width="12" height="3" rx="1.5" fill="#958da1" />
      </svg>
    ),
  },
]
const SWIMLANE_TILES: Tile[] = [
  { spec: { kind: 'swimlane' }, name: 'Swimlane', preview: lanePreview(false) },
  { spec: { kind: 'swimlane', orientation: 'vertical' }, name: 'Swimlane vertikal', preview: lanePreview(true) },
]

const treePreview = (
  <svg width="58" height="36" viewBox="0 0 58 36">
    <rect x="1" y="1" width="56" height="34" rx="4" fill="#141823" stroke={DEFAULT_TREE_COLOR} strokeOpacity=".8" />
    <path d="M9 11V29M9 17H15M9 23H15M9 29H15M19 20V23H25" fill="none" stroke="#4a5164" />
    <rect x="5" y="6" width="7" height="5" rx="1" fill={DEFAULT_TREE_COLOR} />
    <rect x="15" y="15" width="7" height="5" rx="1" fill={DEFAULT_TREE_COLOR} opacity=".85" /><rect x="25" y="16" width="16" height="3" rx="1.5" fill="#dfe2f1" opacity=".7" />
    <rect x="26" y="22" width="18" height="3" rx="1.5" fill="#60a5fa" opacity=".8" />
    <rect x="16" y="28" width="22" height="3" rx="1.5" fill="#dfe2f1" opacity=".55" />
  </svg>
)
const apiPreview = (
  <svg width="58" height="36" viewBox="0 0 58 36">
    <rect x="1" y="1" width="56" height="34" rx="4" fill="#141823" stroke="#3b82f6" strokeOpacity=".8" />
    <rect x="5" y="5" width="13" height="6" rx="1.5" fill="#3b82f6" opacity=".9" /><rect x="21" y="6.5" width="26" height="3" rx="1.5" fill="#dfe2f1" opacity=".75" />
    <rect x="5" y="15" width="48" height="7" rx="1.5" fill="#0f131d" /><rect x="8" y="17" width="10" height="3" rx="1.5" fill="#7aa2f7" /><rect x="21" y="17" width="16" height="3" rx="1.5" fill="#9ece6a" />
    <circle cx="7" cy="27.5" r="1.6" fill="#10b981" /><rect x="11" y="26" width="9" height="3" rx="1.5" fill="#10b981" />
    <circle cx="7" cy="32" r="1.6" fill="#f59e0b" /><rect x="11" y="30.5" width="9" height="3" rx="1.5" fill="#f59e0b" />
  </svg>
)
const OTHER_TILES: Tile[] = [
  { spec: { kind: 'api' }, name: 'API Contract', preview: apiPreview },
  { spec: { kind: 'tree' }, name: 'Struktur Folder', preview: treePreview },
  { spec: { kind: 'code' }, name: 'Code Block', preview: <div className="flex items-center gap-1 rounded-md border border-violet/70 bg-[#141823] px-2 py-1 font-mono text-[10px] text-violet-soft"><Code2 size={11} />code</div> },
  { spec: { kind: 'frame' }, name: 'Frame / Grup', preview: <div className="relative h-8 w-12 rounded-md border-2 border-dashed border-slate-400/70 bg-slate-400/10"><span className="absolute left-1 top-0.5 h-1.5 w-5 rounded-sm bg-slate-400/60" /></div> },
  { spec: { kind: 'comment' }, name: 'Komentar', preview: <div className="grid h-8 w-8 place-items-center rounded-full rounded-bl-sm border border-violet/60 bg-violet/15 text-violet-soft"><MessageSquare size={14} /></div> },
  { spec: { kind: 'sticky' }, name: 'Sticky Note', preview: <div className="grid h-8 w-8 place-items-center rounded-sm bg-amber-200 text-amber-800"><StickyNote size={14} /></div> },
]

type LineTile = { name: string; style: Partial<EdgeStyle> }
const LINE_TILES: LineTile[] = [
  { name: 'Panah siku', style: { line: 'step', dashed: false, arrow: 'end' } },
  { name: 'Panah lurus', style: { line: 'straight', dashed: false, arrow: 'end' } },
  { name: 'Panah lengkung', style: { line: 'curve', dashed: false, arrow: 'end' } },
  { name: 'Putus-putus', style: { line: 'straight', dashed: true, arrow: 'end' } },
  { name: 'Dua arah', style: { line: 'straight', dashed: false, arrow: 'both' } },
  { name: 'Garis', style: { line: 'straight', dashed: false, arrow: 'none' } },
]

function LinePreview({ style }: { style: Partial<EdgeStyle> }) {
  const d = style.line === 'step' ? 'M4 22 H26 V8 H52' : style.line === 'curve' ? 'M4 24 C 24 24, 30 6, 52 8' : 'M4 15 H52'
  const c = 'currentColor'
  return (
    <svg width="60" height="30" viewBox="0 0 60 30" className="overflow-visible">
      <defs>
        <marker id={`lp-${style.line}-${style.arrow}-${style.dashed}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={c} /></marker>
      </defs>
      <path
        d={d} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" strokeDasharray={style.dashed ? '5 4' : undefined}
        markerEnd={style.arrow !== 'none' ? `url(#lp-${style.line}-${style.arrow}-${style.dashed})` : undefined}
        markerStart={style.arrow === 'both' ? `url(#lp-${style.line}-${style.arrow}-${style.dashed})` : undefined}
      />
    </svg>
  )
}

export function Sidebar() {
  const [q, setQ] = useState('')
  const { screenToFlowPosition } = useReactFlow()
  const cs = useDocStore((s) => s.connectorStyle)

  const viewCenter = () => {
    const el = document.querySelector('.react-flow')?.getBoundingClientRect()
    return el ? screenToFlowPosition({ x: el.x + el.width / 2, y: el.y + el.height / 2 }) : { x: 0, y: 0 }
  }
  const addAtCenter = (spec: NewNodeSpec) => {
    const c = viewCenter()
    const n = makeNode(spec, c)
    n.position = { x: c.x - (n.width ?? 150) / 2 + Math.random() * 30, y: c.y - (n.height ?? 60) / 2 + Math.random() * 30 }
    useDocStore.getState().addNodes([n])
  }

  return (
    <aside className="flex h-full shrink-0 border-r border-line bg-panel">
      <div className="flex w-[264px] flex-col overflow-y-auto scroll-thin p-4">
        <h2 className="text-[15px] font-semibold">Elements</h2>
        <p className="mb-3 font-mono text-[11px] text-muted">Drag ke kanvas atau klik</p>
        <label className="mb-4 flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-muted focus-within:border-violet">
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari bentuk flowchart…" className="w-full bg-transparent text-ink outline-none placeholder:text-dim" />
        </label>
        <UploadButton center={viewCenter} />
        {[
          { title: 'Flowchart dasar', tiles: shapeTiles('basic') },
          { title: 'Sequence diagram (UML)', tiles: SEQUENCE_TILES },
          { title: 'Database (ERD)', tiles: TABLE_TILES },
          { title: 'Swimlane (lajur peran)', tiles: SWIMLANE_TILES },
          { title: 'Lainnya', tiles: OTHER_TILES },
        ].map((sec) => {
          const tiles = sec.tiles.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()))
          if (!tiles.length) return null
          return (
            <section key={sec.title} className="mb-4">
              <h3 className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-dim">{sec.title}</h3>
              <div className="grid grid-cols-2 gap-2">
                {tiles.map((t) => (
                  <button
                    key={t.name}
                    draggable
                    title={t.spec.kind === 'shape' ? SHAPES[t.spec.shape].hint : t.spec.kind === 'sequence' ? 'Interaksi antar aktor/sistem berurutan waktu. Pilih lalu klik ikon </> untuk edit sebagai teks Mermaid.' : t.spec.kind === 'table' ? 'Tabel database. Tarik dari titik di tepi baris kolom ke kolom tabel lain untuk membuat relasi FK → PK. Paste SQL CREATE TABLE untuk impor skema.' : t.spec.kind === 'swimlane' ? 'Alur lintas peran/departemen. Drop node ke pita lajur untuk memasukkannya; seret garis antar lajur untuk mengubah ukurannya.' : t.spec.kind === 'api' ? 'Kontrak endpoint API: method, URL, header, query, body request, dan response per status (200, 400, …). Double-click untuk mengedit; salin sebagai cURL atau Markdown.' : t.spec.kind === 'tree' ? 'Pohon folder & file. Double-click isinya untuk menulis dengan indentasi (nama berakhiran / = folder, # untuk komentar). Paste keluaran perintah tree langsung ke kanvas.' : t.spec.kind === 'frame' ? 'Kotak grup berjudul. Node yang di-drop ke dalamnya ikut bergeser bersama frame. Atau pilih beberapa node lalu Ctrl+G.' : t.name}
                    onDragStart={(e) => { e.dataTransfer.setData(DND_MIME, JSON.stringify(t.spec)); e.dataTransfer.effectAllowed = 'move' }}
                    onClick={() => addAtCenter(t.spec)}
                    className="group flex h-[80px] cursor-grab flex-col items-center justify-center gap-2 rounded-xl border border-line bg-card/60 px-1 transition hover:border-violet/60 hover:bg-card active:cursor-grabbing"
                  >
                    <div className="flex h-9 items-center">{t.preview}</div>
                    <span className="truncate font-mono text-[10.5px] text-muted group-hover:text-ink">{t.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        })}
        {LINE_TILES.some((t) => t.name.toLowerCase().includes(q.toLowerCase())) && (
          <section className="mb-4">
            <h3 className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-dim">Garis &amp; panah</h3>
            <div className="grid grid-cols-2 gap-2">
              {LINE_TILES.filter((t) => t.name.toLowerCase().includes(q.toLowerCase())).map((t) => {
                const active = cs.line === t.style.line && cs.dashed === t.style.dashed && cs.arrow === t.style.arrow
                const spec: NewNodeSpec = { kind: 'arrow', style: { ...cs, ...t.style } }
                return (
                  <button
                    key={t.name}
                    draggable
                    title="Klik: tambah panah & jadikan gaya koneksi baru · Drag: letakkan panah"
                    onDragStart={(e) => { useDocStore.getState().setConnectorStyle(t.style); e.dataTransfer.setData(DND_MIME, JSON.stringify(spec)) }}
                    onClick={() => { useDocStore.getState().setConnectorStyle(t.style); addAtCenter(spec) }}
                    className={`flex h-[72px] cursor-grab flex-col items-center justify-center gap-1.5 rounded-xl border transition active:cursor-grabbing ${active ? 'border-violet bg-violet/15 text-violet-soft' : 'border-line bg-card/60 text-ink/80 hover:border-violet/60 hover:bg-card'}`}
                  >
                    <LinePreview style={t.style} />
                    <span className="font-mono text-[10.5px]">{t.name}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </aside>
  )
}

function UploadButton({ center }: { center: () => { x: number; y: number } }) {
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addImagesToCanvas(imageFiles(e.target.files), center()); e.target.value = '' }} />
      <button
        onClick={() => fileRef.current?.click()}
        title="PNG, JPG, SVG, WebP, GIF hingga 20 MB · bisa juga paste (Ctrl+V) atau drop ke kanvas"
        className="grad mb-4 flex w-full items-center justify-center gap-2 rounded-lg py-2 text-[13px] font-semibold text-white"
      >
        <ImagePlus size={15} /> Upload gambar
      </button>
    </>
  )
}
