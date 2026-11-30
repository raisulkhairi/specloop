import { useCallback, useEffect, useState } from 'react'
import { FilePlus2, Loader2, PanelLeftOpen, PenTool } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { anyDirty, flushAll, onFileEvent, useFiles } from '../store/useFiles'
import { ConflictBanner } from '../components/ConflictBanner'
import { usePresentation } from '../store/usePresentation'
import { ProjectTree, createFile } from '../components/ProjectTree'
import { Editor } from './Editor'
import { DocPage } from './DocPage'
import { Logo } from '../components/Logo'
import { EmbedNav, useFocusRequest } from '../lib/embedContext'
import { latestFile } from '../lib/pathTree'
import { externalVersion } from '../lib/sync'
import { kindOf } from '../../shared/fileApi'

type Props = { path: string | null; onOpen: (path: string | null, replace?: boolean) => void }

/** Ruang kerja project: Explorer (pohon `.specsight/`) di kiri, file yang dipilih (Editor / Doc) di kanan. */
export function Workspace({ path, onOpen }: Props) {
  const loaded = useFiles((s) => s.loaded)
  const error = useFiles((s) => s.error)
  const tree = useFiles((s) => s.tree)
  const exists = useFiles((s) => !!path && s.tree.some((e) => e.path === path && e.kind !== 'folder'))
  const kind = path && exists ? kindOf(path) : null
  const currentId = useDocStore((s) => s.currentId)
  const presenting = usePresentation((s) => s.active)
  const [treeOpen, setTreeOpen] = useState(true)

  // tanpa file terpilih (atau file sudah tidak ada) → buka file terbaru
  useEffect(() => {
    if (!loaded || kind) return
    const latest = latestFile(tree)
    if (latest && latest !== path) onOpen(latest, true)
  }, [loaded, kind, tree, path, onOpen])

  // kanvas memakai state editor bersama di store → muat saat file kanvas dipilih
  useEffect(() => {
    const st = useDocStore.getState()
    if (path && kind === 'canvas') { if (st.currentId !== path) void st.closeDoc().then(() => st.openDoc(path)) }
    else if (st.currentId) void st.closeDoc()
  }, [path, kind])
  useEffect(() => () => { void useDocStore.getState().closeDoc() }, [])

  // perubahan dari luar: file kanvas yang terbuka dimuat ulang; rename lewat Explorer mengikuti path baru
  useEffect(() => onFileEvent((e) => {
    const st = useDocStore.getState()
    if (e.type === 'renamed' && path && (path === e.from || path.startsWith(e.from + '/'))) { onOpen(e.to + path.slice(e.from.length), true); return }
    if (!st.currentId) return
    // folder induk file yang terbuka dihapus dari luar
    if (e.type === 'removed' && st.currentId.startsWith(e.path + '/')) { void st.applyExternal(null); return }
    const v = externalVersion(e, st.currentId, useFiles.getState().tree)
    if (v !== undefined) void st.applyExternal(v)
  }), [path, onOpen])

  // tab ditutup / di-refresh dengan edit yang belum tersimpan → simpan sekarang dan minta konfirmasi browser
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      const dirty = anyDirty() || useDocStore.getState().isDirty()
      if (!dirty) return
      void flushAll(); void useDocStore.getState().saveCurrent()
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])

  // "Buka di Editor" dari embed di Doc: buka file kanvasnya lalu sorot elemennya
  const openEmbed = useCallback((p: string, nodeId?: string) => {
    useFocusRequest.setState({ nodeId: nodeId ?? null })
    onOpen(p)
  }, [onOpen])

  let content: React.ReactNode
  if (!loaded) content = <Centered><Loader2 className="animate-spin text-muted" /></Centered>
  else if (error && !tree.length) content = <Centered><p className="text-lg font-semibold text-bad">Server Specsight tidak bisa dihubungi</p><p className="mt-1 text-sm text-muted">{error}</p></Centered>
  else if (path && kind === 'doc') content = <DocPage key={path} path={path} />
  else if (path && kind === 'canvas') content = currentId === path ? <Editor key={path} onOpen={(p) => onOpen(p)} /> : null
  else content = (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line bg-panel px-3"><Logo /><span className="text-[17px] font-bold tracking-tight">Specsight</span></header>
      <Centered>
        <p className="text-lg font-semibold text-ink/80">Belum ada file di .specsight/</p>
        <p className="mt-1 text-sm text-muted">Minta Claude membuat flow atau PRD, atau buat file baru di sini.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button onClick={() => void createFile('canvas', '').then((p) => p && onOpen(p))} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-card"><PenTool size={14} /> Editor baru</button>
          <button onClick={() => void createFile('doc', '').then((p) => p && onOpen(p))} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-card"><FilePlus2 size={14} /> Doc baru</button>
        </div>
      </Centered>
    </div>
  )

  return (
    <div className="flex h-full">
      {!presenting && (treeOpen
        ? <ProjectTree activePath={kind ? path : null} onOpen={(p) => onOpen(p)} onCollapse={() => setTreeOpen(false)} />
        : (
          <div className="flex w-10 shrink-0 flex-col items-center border-r border-line bg-panel pt-3.5">
            <button onClick={() => setTreeOpen(true)} title="Tampilkan explorer" aria-label="Tampilkan explorer" className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-card hover:text-ink"><PanelLeftOpen size={15} /></button>
          </div>
        ))}
      <div className="flex min-w-0 flex-1 flex-col">
        {path && kind && <ConflictBanner path={path} />}
        <div className="min-h-0 flex-1">
          <EmbedNav.Provider value={openEmbed}>{content}</EmbedNav.Provider>
        </div>
      </div>
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full flex-1 place-items-center p-6 text-center"><div>{children}</div></div>
}
