import { useEffect, useRef, useState } from 'react'
import { useReactFlow, useViewport } from '@xyflow/react'
import { ChevronDown, Database, Download, FileImage, FileJson, FileText, Loader2, GitBranch, Presentation, Grid3x3, Hand, ImageDown, MousePointer2, Pencil, Redo2, Undo2, Upload, ZoomIn } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { exportJson, exportPdf, exportPng, exportSql, exportSvg, readJsonFile } from '../lib/exporters'
import { autoLayout } from '../lib/layout'
import { alertDialog } from '../lib/dialog'
import { Logo } from './Logo'
import { MermaidDialog } from './MermaidDialog'
import { usePresentation } from '../store/usePresentation'
import { toast } from './Toast'
import { moveItem } from './ProjectTree'
import { useFiles } from '../store/useFiles'
import { writeFile } from '../lib/api'
import { serializeCanvas } from '../lib/canvasFile'
import { parentOf, renamedPath, uniqueChildPath, validName } from '../lib/pathTree'
import { displayName } from '../../shared/fileApi'

/** Desain dari file JSON export → file kanvas baru di folder `dir`. */
async function importAsFile(file: File, dir: string): Promise<string> {
  const data = await readJsonFile(file)
  const path = uniqueChildPath(useFiles.getState().tree, dir, validName(data.name) ?? 'Import', 'canvas')
  const r = await writeFile(path, serializeCanvas(data), null)
  if (!r.ok) throw new Error(`"${path}" sudah ada`)
  await useFiles.getState().refreshTree()
  return path
}

type Props = { tool: 'select' | 'hand'; setTool: (t: 'select' | 'hand') => void; onImported: (path: string) => void }

/** Ada edit yang belum tersimpan (diperiksa setelah perubahan reda, supaya drag tidak menyerialisasi setiap frame). */
function useDirty() {
  const nodes = useDocStore((s) => s.nodes)
  const edges = useDocStore((s) => s.edges)
  const saved = useDocStore((s) => s.savedText)
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setDirty(useDocStore.getState().isDirty()), 150)
    return () => clearTimeout(t)
  }, [nodes, edges, saved])
  return dirty
}

export function TopBar({ tool, setTool, onImported }: Props) {
  const path = useDocStore((s) => s.currentId)
  const dirty = useDirty()
  const doc = path ? { id: path, name: displayName(path) } : null
  const canUndo = useDocStore((s) => s.past.length > 0)
  const canRedo = useDocStore((s) => s.future.length > 0)
  const { zoomIn, zoomOut, zoomTo, fitView } = useReactFlow()
  const { zoom } = useViewport()
  const [menu, setMenu] = useState<'export' | 'zoom' | 'import' | null>(null)
  const [mermaid, setMermaid] = useState(false)
  const [onlySelected, setOnlySelected] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const selectedCount = useDocStore((s) => s.nodes.filter((n) => n.selected).length)
  const hasTables = useDocStore((s) => s.nodes.some((n) => n.type === 'table'))
  const [editing, setEditing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menu])

  if (!doc) return null
  const st = useDocStore.getState
  const opts = { selectedOnly: onlySelected && selectedCount > 0 }
  /** jalankan export dengan indikator sibuk & pesan error yang jelas */
  const run = async (label: string, fn: () => Promise<unknown>) => {
    if (busy) return
    setBusy(label)
    try {
      const r = await fn()
      if (r === false) toast('Tidak ada yang bisa diekspor.', 'error')
    } catch (err) {
      toast(`Export ${label} gagal: ${(err as Error).message}`, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <div className="flex items-center gap-2.5 px-1.5 py-1">
        <Logo />
        <span className="hidden text-[17px] font-bold tracking-tight 2xl:inline">Specsight</span>
      </div>
      <div className="h-6 w-px shrink-0 bg-line" />
      <div className="flex min-w-[96px] shrink items-center gap-1.5">
        {editing ? (
          <input
            autoFocus
            defaultValue={doc.name}
            onBlur={(e) => { const n = validName(e.target.value); setEditing(false); if (n && n !== doc.name) void moveItem(doc.id, renamedPath(doc.id, n)) }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-56 rounded-md border border-violet bg-bg px-2 py-1 text-[15px] outline-none"
          />
        ) : (
          <button onClick={() => setEditing(true)} title={doc.name} className="group flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-[15px] hover:bg-card">
            <span className="truncate whitespace-nowrap">{doc.name}</span>
            <Pencil size={13} className="shrink-0 text-muted group-hover:text-ink" />
          </button>
        )}
        <span className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-2.5 py-0.5 font-mono text-[10.5px] text-muted 2xl:flex">
          <span className={`h-1.5 w-1.5 rounded-full ${dirty ? 'bg-amber-400' : 'bg-ok'}`} /> {dirty ? 'Menyimpan…' : 'Tersimpan ke file'}
        </span>
      </div>

      <div className="mx-auto flex items-center gap-0.5 rounded-xl border border-line bg-bg/60 p-1">
        <Btn title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => st().undo()}><Undo2 size={17} /></Btn>
        <Btn title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => st().redo()}><Redo2 size={17} /></Btn>
        <div className="mx-1 h-5 w-px bg-line" />
        <Btn title="Select" active={tool === 'select'} onClick={() => setTool('select')}><MousePointer2 size={17} /></Btn>
        <Btn title="Hand / pan" active={tool === 'hand'} onClick={() => setTool('hand')}><Hand size={17} /></Btn>
        <div className="mx-1 h-5 w-px bg-line" />
        <div className="relative">
          <button
            onClick={(e) => { e.stopPropagation(); setMenu(menu === 'zoom' ? null : 'zoom') }}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 font-mono text-xs text-ink/90 hover:bg-card"
          >
            <ZoomIn size={15} /> {Math.round(zoom * 100)}% <ChevronDown size={13} />
          </button>
          {menu === 'zoom' && (
            <Menu>
              <Item onClick={() => zoomIn({ duration: 200 })}>Zoom in</Item>
              <Item onClick={() => zoomOut({ duration: 200 })}>Zoom out</Item>
              <Item onClick={() => zoomTo(1, { duration: 200 })}>100%</Item>
              <Item onClick={() => fitView({ padding: 0.2, duration: 300 })}>Fit ke layar</Item>
            </Menu>
          )}
        </div>
        <Btn
          title="Rapikan otomatis (auto layout)"
          onClick={() => {
            st().snapshot()
            st().setGraph(autoLayout(st().nodes, st().edges, 'TB'), st().edges)
            setTimeout(() => fitView({ padding: 0.2, duration: 400 }), 50)
          }}
        >
          <Grid3x3 size={17} />
        </Btn>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try { onImported(await importAsFile(f, parentOf(doc.id))) } catch (err) { void alertDialog({ title: 'Import gagal', message: (err as Error).message, tone: 'error' }) }
        }}
      />
      <button
        onClick={() => { if (!usePresentation.getState().start()) toast('Belum ada alur untuk dipresentasikan — sambungkan node dengan panah atau tambahkan sequence diagram.', 'error') }}
        className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 font-mono text-[12.5px] hover:bg-card"
        title="Mode presentasi: telusuri alur langkah demi langkah (mulai dari node terpilih bila ada)"
        aria-label="Presentasi"
      >
        <Presentation size={14} /> <span className="hidden 2xl:inline">Presentasi</span>
      </button>
      <div className="relative">
        <button
          onClick={(e) => { e.stopPropagation(); setMenu(menu === 'import' ? null : 'import') }}
          title="Import" aria-label="Import"
          className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 font-mono text-[12.5px] hover:bg-card"
        >
          <Upload size={14} /> <span className="hidden 2xl:inline">Import</span> <ChevronDown size={13} />
        </button>
        {menu === 'import' && (
          <Menu right>
            <Item onClick={() => fileRef.current?.click()}><FileJson size={14} /> File JSON (desain baru)</Item>
            <Item onClick={() => setMermaid(true)}><GitBranch size={14} /> Mermaid / SQL ke kanvas ini…</Item>
          </Menu>
        )}
      </div>
      {mermaid && <MermaidDialog onClose={() => setMermaid(false)} />}
      <div className="relative">
        <button
          onClick={(e) => { e.stopPropagation(); setMenu(menu === 'export' ? null : 'export') }}
          className="grad glow flex items-center gap-2 rounded-lg px-3.5 py-1.5 font-mono text-[12.5px] font-semibold text-white"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {busy ? `Export ${busy}…` : 'Export'} <ChevronDown size={14} />
        </button>
        {menu === 'export' && (
          <Menu right>
            {selectedCount > 0 && (
              <label onClick={(e) => e.stopPropagation()} className="mb-1 flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-muted hover:bg-card-hi hover:text-ink">
                <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} className="accent-violet-500" />
                Hanya yang dipilih ({selectedCount})
              </label>
            )}
            <Item onClick={() => run('PNG', () => exportPng(st().nodes, st().edges, doc.name, opts))}><ImageDown size={14} /> PNG (gambar)</Item>
            <Item onClick={() => run('SVG', () => exportSvg(doc.name, st().nodes, st().edges, opts))}><FileImage size={14} /> SVG (vektor, bisa diedit)</Item>
            <Item onClick={() => run('PDF', () => exportPdf(doc.name, st().nodes, st().edges, opts))}><FileText size={14} /> PDF (vektor)</Item>
            {hasTables && <Item onClick={() => run('SQL', async () => exportSql(doc.name, st().nodes, st().edges, opts))}><Database size={14} /> SQL (CREATE TABLE)</Item>}
            <div className="my-1 h-px bg-line" />
            <Item onClick={() => exportJson(doc.name, st().nodes, st().edges)}><FileJson size={14} /> JSON (bisa di-import)</Item>
          </Menu>
        )}
      </div>
    </header>
  )
}

function Btn({ active, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return <button {...p} className={`rounded-lg p-1.5 transition disabled:opacity-30 ${active ? 'bg-violet/25 text-violet-soft' : 'text-ink/80 hover:bg-card hover:text-ink'}`} />
}
const Menu = ({ children, right }: { children: React.ReactNode; right?: boolean }) => (
  <div className={`absolute top-full z-50 mt-2 min-w-48 rounded-xl border border-line bg-card p-1 shadow-2xl shadow-black/60 ${right ? 'right-0' : 'left-0'}`}>{children}</div>
)
const Item = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
  <button onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] hover:bg-card-hi">{children}</button>
)
