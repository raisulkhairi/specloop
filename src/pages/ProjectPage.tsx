import { useCallback, useEffect, useState } from 'react'
import { FilePlus2, PanelLeftOpen, PenTool } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { usePresentation } from '../store/usePresentation'
import { ProjectTree } from '../components/ProjectTree'
import { Editor } from './Editor'
import { DocPage } from './DocPage'
import { Logo } from '../components/Logo'
import { EmbedNav, useFocusRequest } from '../lib/embedContext'

type Props = { projectId: string; docId: string | null; onOpenDoc: (id: string, replace?: boolean) => void; onHome: () => void }

/** Ruang kerja project: Explorer (pohon folder) di kiri, file yang dipilih (Editor / Doc) di kanan. */
export function ProjectPage({ projectId, docId, onOpenDoc, onHome }: Props) {
  const kind = useDocStore((s) => (docId && s.docs[docId]?.projectId === projectId ? s.docs[docId].kind ?? 'canvas' : null))
  const currentId = useDocStore((s) => s.currentId)
  const presenting = usePresentation((s) => s.active)
  const [treeOpen, setTreeOpen] = useState(true)

  // tanpa file terpilih (atau file sudah dihapus) → buka file terbaru di project ini
  useEffect(() => {
    if (kind) return
    const latest = Object.values(useDocStore.getState().docs).filter((d) => d.projectId === projectId).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    if (latest) onOpenDoc(latest.id, true)
  }, [kind, projectId, onOpenDoc])

  // kanvas memakai state editor bersama di store → muat saat file kanvas dipilih
  useEffect(() => {
    const st = useDocStore.getState()
    if (docId && kind === 'canvas') { if (st.currentId !== docId) { st.saveCurrent(); st.openDoc(docId) } }
    else if (st.currentId) st.closeDoc()
  }, [docId, kind])
  // simpan kanvas saat keluar dari project
  useEffect(() => () => useDocStore.getState().closeDoc(), [])

  const loc = () => {
    const st = useDocStore.getState()
    const folder = Object.values(st.folders).find((f) => f.projectId === projectId && f.parentId === null)
    return { projectId, folderId: folder?.id ?? null }
  }

  // "Buka di Editor" dari embed di Doc: buka file kanvasnya lalu sorot elemennya
  const openEmbed = useCallback((id: string, nodeId?: string) => {
    useFocusRequest.setState({ nodeId: nodeId ?? null })
    onOpenDoc(id)
  }, [onOpenDoc])

  let content: React.ReactNode
  if (docId && kind === 'text') content = <DocPage key={docId} id={docId} onHome={onHome} />
  else if (docId && kind === 'canvas') content = currentId === docId ? <Editor key={docId} onHome={onHome} onOpen={(id) => onOpenDoc(id)} /> : null
  else content = (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center border-b border-line bg-panel px-3">
        <button onClick={onHome} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-card" title="Kembali ke Home">
          <Logo /><span className="text-[17px] font-bold tracking-tight">Syntext</span>
        </button>
      </header>
      <div className="grid flex-1 place-items-center p-6 text-center">
        <div>
          <p className="text-lg font-semibold text-ink/80">Belum ada file yang dibuka</p>
          <p className="mt-1 text-sm text-muted">Pilih file di Explorer, atau buat yang baru.</p>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={() => onOpenDoc(useDocStore.getState().createDoc('blank', 'Editor baru', loc()))} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-card"><PenTool size={14} /> Editor baru</button>
            <button onClick={() => onOpenDoc(useDocStore.getState().createTextDoc(loc(), 'Doc baru'))} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-card"><FilePlus2 size={14} /> Doc baru</button>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex h-full">
      {!presenting && (treeOpen
        ? <ProjectTree projectId={projectId} activeDocId={kind ? docId : null} onOpen={(id) => onOpenDoc(id)} onCollapse={() => setTreeOpen(false)} />
        : (
          <div className="flex w-10 shrink-0 flex-col items-center border-r border-line bg-panel pt-3.5">
            <button onClick={() => setTreeOpen(true)} title="Tampilkan explorer" aria-label="Tampilkan explorer" className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-card hover:text-ink"><PanelLeftOpen size={15} /></button>
          </div>
        ))}
      <div className="min-w-0 flex-1">
        <EmbedNav.Provider value={openEmbed}>{content}</EmbedNav.Provider>
      </div>
    </div>
  )
}
