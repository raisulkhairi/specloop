import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FilePlus2, FileText, Folder as FolderIcon, FolderOpen, FolderPlus, MoreHorizontal, PanelLeftClose, Pencil, PenTool, Trash2 } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { canMoveFolder, folderContents, folderPath, projectScope } from '../lib/folders'
import { toast } from './Toast'
import { confirmDialog } from '../lib/dialog'
import type { Doc, Folder, Loc } from '../types'

type Item = { type: 'folder' | 'doc'; id: string }
type Menu = { item: Item; x: number; y: number }
const DRAG_MIME = 'application/x-syntext-tree'
const ROW_PAD = 8
const INDENT = 14

/**
 * Explorer project (gaya VS Code): pohon folder bersarang berisi file Editor (kanvas) & Doc.
 * Klik file untuk membukanya; klik kanan / ⋯ untuk menambah, mengganti nama, menghapus; drag untuk memindahkan.
 */
export function ProjectTree({ projectId, activeDocId, onOpen, onCollapse }: { projectId: string; activeDocId: string | null; onOpen: (docId: string) => void; onCollapse: () => void }) {
  const project = useDocStore((s) => s.projects[projectId])
  const allFolders = useDocStore((s) => s.folders)
  const allDocs = useDocStore((s) => s.docs)
  const { folders, docs } = useMemo(() => projectScope(allFolders, allDocs, projectId), [allFolders, allDocs, projectId])
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  /** folder yang dipilih: id, `null` = root project (klik area kosong), `undefined` = ikut folder file aktif */
  const [selectedFolder, setSelectedFolder] = useState<string | null | undefined>(undefined)
  const [renaming, setRenaming] = useState<string | null>(null) // kunci item / 'project'
  const [menu, setMenu] = useState<Menu | null>(null)
  const [rootOver, setRootOver] = useState(false)

  // buka otomatis folder induk file yang aktif (sekali per perubahan file aktif; user tetap bisa menutupnya)
  const activeFolder = activeDocId ? docs[activeDocId]?.folderId ?? null : null
  const [revealed, setRevealed] = useState<string | null>(null)
  if (activeFolder !== revealed) {
    setRevealed(activeFolder)
    const ancestors = folderPath(folders, activeFolder).map((f) => f.id)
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

  if (!project) return null
  const st = useDocStore.getState
  const key = (i: Item) => `${i.type}:${i.id}`
  /** folder tujuan tombol "+" di header: folder yang dipilih, folder file aktif, atau root project */
  const target = selectedFolder === null ? null : selectedFolder && folders[selectedFolder] ? selectedFolder : activeFolder && folders[activeFolder] ? activeFolder : null
  const expand = (id: string | null) => { if (id) setCollapsed((c) => { const n = new Set(c); n.delete(id); return n }) }

  const add = (kind: 'folder' | 'canvas' | 'text', parent: string | null) => {
    const loc: Loc = { projectId, folderId: parent }
    expand(parent)
    if (kind === 'folder') {
      const id = st().createFolder('Folder baru', loc)
      setSelectedFolder(id)
      setRenaming(key({ type: 'folder', id }))
      return
    }
    const id = kind === 'canvas' ? st().createDoc('blank', 'Editor baru', loc) : st().createTextDoc(loc, 'Doc baru')
    onOpen(id)
    setRenaming(key({ type: 'doc', id }))
  }

  const remove = async (item: Item) => {
    if (item.type === 'folder') {
      const f = folders[item.id]
      const c = folderContents(folders, docs, item.id)
      const n = c.folders.length + c.docs.length
      const ok = await confirmDialog({
        title: `Hapus folder "${f.name}"?`,
        message: n ? 'Semua subfolder dan file di dalamnya ikut terhapus. Tindakan ini tidak bisa dibatalkan.' : 'Tindakan ini tidak bisa dibatalkan.',
        confirmLabel: 'Hapus', danger: true,
      })
      if (!ok) return
      st().deleteFolder(item.id)
      if (selectedFolder === item.id) setSelectedFolder(undefined)
    } else {
      const d = docs[item.id]
      const ok = await confirmDialog({ title: `Hapus "${d.name}"?`, message: `${d.kind === 'text' ? 'Doc' : 'Editor'} ini akan dihapus permanen.`, confirmLabel: 'Hapus', danger: true })
      if (ok) st().deleteDoc(item.id)
    }
  }

  const commitRename = (item: Item | 'project', value: string) => {
    setRenaming(null)
    const v = value.trim()
    if (!v) return
    if (item === 'project') st().renameProject(projectId, v)
    else if (item.type === 'folder') st().renameFolder(item.id, v)
    else st().renameDoc(item.id, v)
  }

  const move = (raw: string, to: string | null) => {
    const item = JSON.parse(raw) as Item
    if (item.type === 'folder') {
      if (item.id === to || folders[item.id]?.parentId === to) return
      if (!canMoveFolder(folders, item.id, to)) { toast('Folder tidak bisa dipindah ke dalam dirinya sendiri', 'error'); return }
      st().moveFolder(item.id, to)
    } else {
      if ((docs[item.id]?.folderId ?? null) === to) return
      st().moveDoc(item.id, to)
    }
    expand(to)
  }

  const openMenu = (e: React.MouseEvent, item: Item) => {
    e.preventDefault(); e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenu({ item, x: e.type === 'contextmenu' ? e.clientX : r.right, y: e.type === 'contextmenu' ? e.clientY : r.bottom })
  }

  const renderLevel = (parent: string | null, depth: number): React.ReactNode => {
    const c = folderContents(folders, docs, parent)
    return (
      <>
        {c.folders.map((f) => (
          <FolderRow
            key={f.id} folder={f} depth={depth}
            open={!collapsed.has(f.id)} selected={selectedFolder === f.id}
            renaming={renaming === key({ type: 'folder', id: f.id })}
            onToggle={() => { setSelectedFolder(f.id); setCollapsed((s) => { const n = new Set(s); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n }) }}
            onMenu={(e) => openMenu(e, { type: 'folder', id: f.id })}
            onRename={(v) => commitRename({ type: 'folder', id: f.id }, v)}
            onCancelRename={() => setRenaming(null)}
            onDropItem={(raw) => move(raw, f.id)}
          >
            {!collapsed.has(f.id) && renderLevel(f.id, depth + 1)}
          </FolderRow>
        ))}
        {c.docs.map((d) => (
          <DocRow
            key={d.id} doc={d} depth={depth} active={d.id === activeDocId}
            renaming={renaming === key({ type: 'doc', id: d.id })}
            onOpen={() => { setSelectedFolder(undefined); onOpen(d.id) }}
            onMenu={(e) => openMenu(e, { type: 'doc', id: d.id })}
            onRename={(v) => commitRename({ type: 'doc', id: d.id }, v)}
            onCancelRename={() => setRenaming(null)}
            onDropItem={(raw) => move(raw, d.folderId && folders[d.folderId] ? d.folderId : null)}
          />
        ))}
      </>
    )
  }

  const empty = Object.keys(folders).length === 0 && Object.keys(docs).length === 0
  const menuFolder = menu?.item.type === 'folder' ? menu.item.id : null

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-panel" aria-label="Explorer project">
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line pl-3 pr-1.5">
        {renaming === 'project'
          ? <RenameInput value={project.name} onCommit={(v) => commitRename('project', v)} onCancel={() => setRenaming(null)} className="text-[13px] font-semibold" />
          : <button onDoubleClick={() => setRenaming('project')} title="Double-click untuk ganti nama project" className="min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold">{project.name}</button>}
        <IconBtn title={target ? `Folder baru di "${folders[target].name}"` : 'Folder baru'} onClick={() => add('folder', target)}><FolderPlus size={15} /></IconBtn>
        <IconBtn title={target ? `Editor baru di "${folders[target].name}"` : 'Editor baru'} onClick={() => add('canvas', target)}><PenTool size={14} /></IconBtn>
        <IconBtn title={target ? `Doc baru di "${folders[target].name}"` : 'Doc baru'} onClick={() => add('text', target)}><FilePlus2 size={15} /></IconBtn>
        <IconBtn title="Sembunyikan explorer" onClick={onCollapse}><PanelLeftClose size={15} /></IconBtn>
      </div>

      <div
        role="tree"
        className={`scroll-thin min-h-0 flex-1 overflow-y-auto py-1.5 ${rootOver ? 'bg-violet/5' : ''}`}
        onClick={(e) => { if (e.target === e.currentTarget) setSelectedFolder(null) }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setRootOver(true) } }}
        onDragLeave={(e) => { if (e.target === e.currentTarget) setRootOver(false) }}
        onDrop={(e) => { setRootOver(false); const raw = e.dataTransfer.getData(DRAG_MIME); if (raw) { e.preventDefault(); move(raw, null) } }}
      >
        {empty ? (
          <div className="px-4 py-6 text-center text-[13px] text-muted">
            Project masih kosong.
            <button onClick={() => add('folder', null)} className="mx-auto mt-3 flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-ink hover:bg-card"><FolderPlus size={14} /> Folder baru</button>
          </div>
        ) : renderLevel(null, 0)}
      </div>

      {menu && (
        <div
          role="menu"
          className="fixed z-50 w-48 rounded-xl border border-line bg-card p-1 shadow-2xl"
          style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y + 4, window.innerHeight - 220) }}
          onClick={(e) => e.stopPropagation()}
        >
          {menuFolder && (
            <>
              <MenuItem icon={<FolderPlus size={14} />} onClick={() => { setMenu(null); add('folder', menuFolder) }}>Subfolder baru</MenuItem>
              <MenuItem icon={<PenTool size={13} />} onClick={() => { setMenu(null); add('canvas', menuFolder) }}>Editor baru</MenuItem>
              <MenuItem icon={<FilePlus2 size={14} />} onClick={() => { setMenu(null); add('text', menuFolder) }}>Doc baru</MenuItem>
              <div className="my-1 h-px bg-line" />
            </>
          )}
          <MenuItem icon={<Pencil size={13} />} onClick={() => { setRenaming(key(menu.item)); setMenu(null) }}>Ganti nama</MenuItem>
          <MenuItem icon={<Trash2 size={13} />} danger onClick={() => { const i = menu.item; setMenu(null); void remove(i) }}>Hapus</MenuItem>
        </div>
      )}
    </aside>
  )
}

const rowCls = 'group flex h-7 w-full cursor-pointer items-center gap-1.5 pr-1 text-[13px] outline-none'

function FolderRow({ folder, depth, open, selected, renaming, onToggle, onMenu, onRename, onCancelRename, onDropItem, children }: {
  folder: Folder; depth: number; open: boolean; selected: boolean; renaming: boolean
  onToggle: () => void; onMenu: (e: React.MouseEvent) => void; onRename: (v: string) => void; onCancelRename: () => void; onDropItem: (raw: string) => void
  children: React.ReactNode
}) {
  const [over, setOver] = useState(false)
  return (
    <div role="treeitem" aria-expanded={open} aria-selected={selected}>
      <div
        draggable={!renaming}
        onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ type: 'folder', id: folder.id })); e.dataTransfer.effectAllowed = 'move' }}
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

function DocRow({ doc, depth, active, renaming, onOpen, onMenu, onRename, onCancelRename, onDropItem }: {
  doc: Doc; depth: number; active: boolean; renaming: boolean
  onOpen: () => void; onMenu: (e: React.MouseEvent) => void; onRename: (v: string) => void; onCancelRename: () => void
  /** item yang di-drop ke sebuah file masuk ke folder file itu */
  onDropItem: (raw: string) => void
}) {
  const isText = doc.kind === 'text'
  return (
    <div
      role="treeitem" aria-selected={active} tabIndex={0}
      draggable={!renaming}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ type: 'doc', id: doc.id })); e.dataTransfer.effectAllowed = 'move' }}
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
