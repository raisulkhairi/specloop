import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FilePlus2, FileText, Folder as FolderIcon, FolderOpen, FolderPlus, MoreHorizontal, PanelLeftClose, Pencil, PenTool, Trash2 } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { flushAll, useFiles } from '../store/useFiles'
import { makeFolder, movePath, removePath, writeFile } from '../lib/api'
import { serializeCanvas } from '../lib/canvasFile'
import { childrenOf, joinPath, parentOf, renamedPath, uniqueChildPath, validName } from '../lib/pathTree'
import { toast } from './Toast'
import { confirmDialog } from '../lib/dialog'
import { CommentsPanel } from './CommentsPanel'
import type { TreeEntry } from '../../shared/fileApi'

type Menu = { path: string; x: number; y: number }
const DRAG_MIME = 'application/x-specsight-tree'
const ROW_PAD = 8
const INDENT = 14

const fail = (err: unknown) => toast((err as Error).message, 'error')

/** Buat file kanvas/Doc kosong (atau folder) di `dir`; mengembalikan path-nya. */
export async function createFile(kind: 'canvas' | 'doc' | 'folder', dir: string): Promise<string | null> {
  const files = useFiles.getState()
  const base = kind === 'canvas' ? 'Editor baru' : kind === 'doc' ? 'Doc baru' : 'Folder baru'
  const path = uniqueChildPath(files.tree, dir, base, kind)
  try {
    if (kind === 'folder') await makeFolder(path)
    else {
      const r = await writeFile(path, kind === 'canvas' ? serializeCanvas({ name: base, nodes: [], edges: [] }) : '', null)
      if (!r.ok) { toast(`"${path}" sudah ada`, 'error'); return null }
    }
  } catch (err) { fail(err); return null }
  await files.refreshTree()
  return path
}

/** Rename/pindah lewat server; referensi di file lain ikut diperbarui. */
export async function moveItem(from: string, to: string): Promise<boolean> {
  if (from === to) return false
  await flushAll()
  await useDocStore.getState().saveCurrent()
  try {
    const { rewritten } = await movePath(from, to)
    if (rewritten.length) toast(`${rewritten.length} file lain diperbarui`, 'success')
    await useFiles.getState().refreshTree()
    return true
  } catch (err) { fail(err); return false }
}

/**
 * Explorer project (gaya VS Code): pohon folder `.specsight/` berisi file Editor (kanvas) & Doc.
 * Klik file untuk membukanya; klik kanan / ⋯ untuk menambah, mengganti nama, menghapus; drag untuk memindahkan.
 */
export function ProjectTree({ activePath, onOpen, onCollapse }: { activePath: string | null; onOpen: (path: string) => void; onCollapse: () => void }) {
  const tree = useFiles((s) => s.tree)
  const project = useFiles((s) => s.info?.project ?? 'Project')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  /** folder yang dipilih: path, `''` = root (klik area kosong), `undefined` = ikut folder file aktif */
  const [selectedFolder, setSelectedFolder] = useState<string | undefined>(undefined)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [rootOver, setRootOver] = useState(false)

  // buka otomatis folder induk file yang aktif (sekali per perubahan file aktif; user tetap bisa menutupnya)
  const activeFolder = activePath ? parentOf(activePath) : ''
  const [revealed, setRevealed] = useState<string | null>(null)
  if (activeFolder !== revealed) {
    setRevealed(activeFolder)
    const ancestors = activeFolder ? activeFolder.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')) : []
    if (ancestors.some((id) => collapsed.has(id))) setCollapsed(new Set([...collapsed].filter((id) => !ancestors.includes(id))))
  }

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', onKey); window.removeEventListener('resize', close) }
  }, [menu])

  const byPath = new Map(tree.map((e) => [e.path, e]))
  const isFolder = (p: string) => byPath.get(p)?.kind === 'folder'
  /** folder tujuan tombol "+" di header: folder yang dipilih, folder file aktif, atau root */
  const target = selectedFolder !== undefined && (selectedFolder === '' || isFolder(selectedFolder)) ? selectedFolder : isFolder(activeFolder) ? activeFolder : ''
  const expand = (dir: string) => { if (dir) setCollapsed((c) => { const n = new Set(c); n.delete(dir); return n }) }

  const add = async (kind: 'folder' | 'canvas' | 'doc', dir: string) => {
    expand(dir)
    const p = await createFile(kind, dir)
    if (!p) return
    if (kind === 'folder') setSelectedFolder(p)
    else onOpen(p)
    setRenaming(p)
  }

  const remove = async (e: TreeEntry) => {
    const inside = e.kind === 'folder' ? tree.filter((x) => x.path.startsWith(e.path + '/')).length : 0
    const ok = await confirmDialog({
      title: e.kind === 'folder' ? `Hapus folder "${e.name}"?` : `Hapus "${e.name}"?`,
      message: e.kind === 'folder'
        ? inside ? 'Semua subfolder dan file di dalamnya ikut terhapus dari disk.' : 'Folder kosong ini akan dihapus dari disk.'
        : `${e.kind === 'doc' ? 'Doc' : 'Editor'} ini akan dihapus dari disk.`,
      confirmLabel: 'Hapus', danger: true,
    })
    if (!ok) return
    try {
      await flushAll()
      await removePath(e.path)
      await useFiles.getState().refreshTree()
      if (selectedFolder === e.path) setSelectedFolder(undefined)
    } catch (err) { fail(err) }
  }

  const commitRename = async (path: string, value: string) => {
    setRenaming(null)
    const name = validName(value)
    const cur = byPath.get(path)
    if (!cur || value.trim() === cur.name) return
    if (!name) { toast('Nama tidak boleh kosong, berisi "/", atau berawalan titik', 'error'); return }
    await moveItem(path, renamedPath(path, name))
  }

  const move = async (from: string, toDir: string) => {
    if (parentOf(from) === toDir) return
    if (toDir === from || toDir.startsWith(from + '/')) { toast('Folder tidak bisa dipindah ke dalam dirinya sendiri', 'error'); return }
    if (await moveItem(from, joinPath(toDir, from.slice(from.lastIndexOf('/') + 1)))) expand(toDir)
  }

  const openMenu = (e: React.MouseEvent, path: string) => {
    e.preventDefault(); e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenu({ path, x: e.type === 'contextmenu' ? e.clientX : r.right, y: e.type === 'contextmenu' ? e.clientY : r.bottom })
  }

  const renderLevel = (dir: string, depth: number): React.ReactNode => childrenOf(tree, dir).map((e) => (e.kind === 'folder'
    ? (
      <FolderRow
        key={e.path} entry={e} depth={depth}
        open={!collapsed.has(e.path)} selected={selectedFolder === e.path}
        renaming={renaming === e.path}
        onToggle={() => { setSelectedFolder(e.path); setCollapsed((s) => { const n = new Set(s); if (n.has(e.path)) n.delete(e.path); else n.add(e.path); return n }) }}
        onMenu={(ev) => openMenu(ev, e.path)}
        onRename={(v) => void commitRename(e.path, v)}
        onCancelRename={() => setRenaming(null)}
        onDropItem={(raw) => void move(raw, e.path)}
      >
        {!collapsed.has(e.path) && renderLevel(e.path, depth + 1)}
      </FolderRow>
    )
    : (
      <DocRow
        key={e.path} entry={e} depth={depth} active={e.path === activePath}
        renaming={renaming === e.path}
        onOpen={() => { setSelectedFolder(undefined); onOpen(e.path) }}
        onMenu={(ev) => openMenu(ev, e.path)}
        onRename={(v) => void commitRename(e.path, v)}
        onCancelRename={() => setRenaming(null)}
        onDropItem={(raw) => void move(raw, dir)}
      />
    )))

  const menuEntry = menu ? byPath.get(menu.path) : undefined
  const menuFolder = menuEntry?.kind === 'folder' ? menuEntry.path : null
  const where = target ? ` di "${byPath.get(target)?.name ?? target}"` : ''

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-panel" aria-label="Explorer project">
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line pl-3 pr-1.5">
        <span title="Folder .specsight/ di project ini" className="min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold">{project}</span>
        <IconBtn title={`Folder baru${where}`} onClick={() => void add('folder', target)}><FolderPlus size={15} /></IconBtn>
        <IconBtn title={`Editor baru${where}`} onClick={() => void add('canvas', target)}><PenTool size={14} /></IconBtn>
        <IconBtn title={`Doc baru${where}`} onClick={() => void add('doc', target)}><FilePlus2 size={15} /></IconBtn>
        <IconBtn title="Sembunyikan explorer" onClick={onCollapse}><PanelLeftClose size={15} /></IconBtn>
      </div>

      <div
        role="tree"
        className={`scroll-thin min-h-0 flex-1 overflow-y-auto py-1.5 ${rootOver ? 'bg-violet/5' : ''}`}
        onClick={(e) => { if (e.target === e.currentTarget) setSelectedFolder('') }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setRootOver(true) } }}
        onDragLeave={(e) => { if (e.target === e.currentTarget) setRootOver(false) }}
        onDrop={(e) => { setRootOver(false); const raw = e.dataTransfer.getData(DRAG_MIME); if (raw) { e.preventDefault(); void move(raw, '') } }}
      >
        {tree.length === 0 ? (
          <div className="px-4 py-6 text-center text-[13px] text-muted">
            Folder .specsight/ masih kosong.
            <button onClick={() => void add('folder', '')} className="mx-auto mt-3 flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-ink hover:bg-card"><FolderPlus size={14} /> Folder baru</button>
          </div>
        ) : renderLevel('', 0)}
      </div>

      <CommentsPanel onOpen={onOpen} />

      {menu && menuEntry && (
        <div
          role="menu"
          className="fixed z-50 w-48 rounded-xl border border-line bg-card p-1 shadow-2xl"
          style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y + 4, window.innerHeight - 220) }}
          onClick={(e) => e.stopPropagation()}
        >
          {menuFolder !== null && (
            <>
              <MenuItem icon={<FolderPlus size={14} />} onClick={() => { setMenu(null); void add('folder', menuFolder) }}>Subfolder baru</MenuItem>
              <MenuItem icon={<PenTool size={13} />} onClick={() => { setMenu(null); void add('canvas', menuFolder) }}>Editor baru</MenuItem>
              <MenuItem icon={<FilePlus2 size={14} />} onClick={() => { setMenu(null); void add('doc', menuFolder) }}>Doc baru</MenuItem>
              <div className="my-1 h-px bg-line" />
            </>
          )}
          <MenuItem icon={<Pencil size={13} />} onClick={() => { setRenaming(menu.path); setMenu(null) }}>Ganti nama</MenuItem>
          <MenuItem icon={<Trash2 size={13} />} danger onClick={() => { setMenu(null); void remove(menuEntry) }}>Hapus</MenuItem>
        </div>
      )}
    </aside>
  )
}

const rowCls = 'group flex h-7 w-full cursor-pointer items-center gap-1.5 pr-1 text-[13px] outline-none'

function FolderRow({ entry: folder, depth, open, selected, renaming, onToggle, onMenu, onRename, onCancelRename, onDropItem, children }: {
  entry: TreeEntry; depth: number; open: boolean; selected: boolean; renaming: boolean
  onToggle: () => void; onMenu: (e: React.MouseEvent) => void; onRename: (v: string) => void; onCancelRename: () => void; onDropItem: (raw: string) => void
  children: React.ReactNode
}) {
  const [over, setOver] = useState(false)
  return (
    <div role="treeitem" aria-expanded={open} aria-selected={selected}>
      <div
        draggable={!renaming}
        onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, folder.path); e.dataTransfer.effectAllowed = 'move' }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); e.stopPropagation(); setOver(true) } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { setOver(false); const raw = e.dataTransfer.getData(DRAG_MIME); if (raw) { e.preventDefault(); e.stopPropagation(); onDropItem(raw) } }}
        onClick={renaming ? undefined : onToggle}
        onContextMenu={onMenu}
        onKeyDown={(e) => { if (!renaming && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onToggle() } }}
        tabIndex={0}
        style={{ paddingLeft: ROW_PAD + depth * INDENT }}
        className={`${rowCls} ${over ? 'bg-violet/20' : selected ? 'bg-card-hi/70' : 'hover:bg-card'} focus-visible:bg-card`}
      >
        {open ? <ChevronDown size={14} className="shrink-0 text-dim" /> : <ChevronRight size={14} className="shrink-0 text-dim" />}
        {open ? <FolderOpen size={15} className="shrink-0 text-violet-soft" /> : <FolderIcon size={15} className="shrink-0 text-violet-soft" />}
        {renaming
          ? <RenameInput value={folder.name} onCommit={onRename} onCancel={onCancelRename} />
          : <span className="min-w-0 flex-1 truncate">{folder.name}</span>}
        {!renaming && <MoreBtn onClick={onMenu} label={`Aksi folder ${folder.name}`} />}
      </div>
      {open && <div role="group" className="relative">
        {/* garis panduan kedalaman */}
        <span aria-hidden className="pointer-events-none absolute bottom-0 top-0 w-px bg-line" style={{ left: ROW_PAD + depth * INDENT + 6 }} />
        {children}
      </div>}
    </div>
  )
}

function DocRow({ entry: doc, depth, active, renaming, onOpen, onMenu, onRename, onCancelRename, onDropItem }: {
  entry: TreeEntry; depth: number; active: boolean; renaming: boolean
  onOpen: () => void; onMenu: (e: React.MouseEvent) => void; onRename: (v: string) => void; onCancelRename: () => void
  /** item yang di-drop ke sebuah file masuk ke folder file itu */
  onDropItem: (raw: string) => void
}) {
  const isText = doc.kind === 'doc'
  return (
    <div
      role="treeitem" aria-selected={active} tabIndex={0}
      draggable={!renaming}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, doc.path); e.dataTransfer.effectAllowed = 'move' }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); e.stopPropagation() } }}
      onDrop={(e) => { const raw = e.dataTransfer.getData(DRAG_MIME); if (raw) { e.preventDefault(); e.stopPropagation(); onDropItem(raw) } }}
      onClick={renaming ? undefined : onOpen}
      onContextMenu={onMenu}
      onKeyDown={(e) => { if (!renaming && e.key === 'Enter') onOpen() }}
      style={{ paddingLeft: ROW_PAD + depth * INDENT + 20 }}
      className={`${rowCls} ${active ? 'bg-violet/15 text-ink' : 'text-ink/85 hover:bg-card'} focus-visible:bg-card`}
    >
      {isText ? <FileText size={14} className="shrink-0 text-cyan" /> : <PenTool size={13} className="shrink-0 text-violet-soft" />}
      {renaming
        ? <RenameInput value={doc.name} onCommit={onRename} onCancel={onCancelRename} />
        : <span className="min-w-0 flex-1 truncate">{doc.name}</span>}
      {!renaming && <MoreBtn onClick={onMenu} label={`Aksi ${doc.name}`} />}
    </div>
  )
}

function RenameInput({ value, onCommit, onCancel, className = '' }: { value: string; onCommit: (v: string) => void; onCancel: () => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  useEffect(() => { ref.current?.focus(); ref.current?.select() }, [])
  const finish = (fn: () => void) => { if (done.current) return; done.current = true; fn() }
  return (
    <input
      ref={ref}
      defaultValue={value}
      aria-label="Nama"
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => finish(() => onCommit(e.target.value))}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(() => onCommit(e.currentTarget.value))
        if (e.key === 'Escape') finish(onCancel)
      }}
      className={`min-w-0 flex-1 rounded border border-violet/60 bg-bg px-1.5 py-0.5 text-[13px] outline-none ${className}`}
    />
  )
}

function MoreBtn({ onClick, label }: { onClick: (e: React.MouseEvent) => void; label: string }) {
  return (
    <button onClick={onClick} aria-label={label} aria-haspopup="menu" tabIndex={-1}
      className="grid h-5 w-5 shrink-0 place-items-center rounded text-dim opacity-0 hover:bg-card-hi hover:text-ink group-hover:opacity-100 group-focus-visible:opacity-100">
      <MoreHorizontal size={14} />
    </button>
  )
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return <button title={title} aria-label={title} onClick={onClick} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-card hover:text-ink">{children}</button>
}

function MenuItem({ icon, danger, onClick, children }: { icon: React.ReactNode; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-card-hi ${danger ? 'text-bad' : ''}`}>
      {icon}{children}
    </button>
  )
}
