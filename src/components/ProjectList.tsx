import { useEffect, useMemo, useState } from 'react'
import { FolderTree, LayoutTemplate, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { MiniPreview } from './MiniPreview'
import { projectStats } from '../lib/folders'
import { confirmDialog, promptDialog } from '../lib/dialog'

const ago = (t: number) => {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'baru saja'
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`
  return `${Math.floor(s / 86400)} hari lalu`
}

/** Daftar project di Home. */
export function ProjectList({ onOpen }: { onOpen: (projectId: string) => void }) {
  const projects = useDocStore((s) => s.projects)
  const folders = useDocStore((s) => s.folders)
  const docs = useDocStore((s) => s.docs)
  const [menu, setMenu] = useState<string | null>(null)

  const list = useMemo(() => Object.values(projects).map((p) => {
    const stats = projectStats(folders, docs, p.id)
    return { p, stats, updatedAt: Math.max(p.updatedAt, stats.latest?.updatedAt ?? 0) }
  }).sort((a, b) => b.updatedAt - a.updatedAt), [projects, folders, docs])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', onKey) }
  }, [menu])

  const st = useDocStore.getState

  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">Project saya</h2>
      {list.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-line p-10 text-center text-muted">
          <LayoutTemplate className="mx-auto mb-2 opacity-60" />
          Belum ada project. Klik Mulai atau pilih template di atas.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {list.map(({ p, stats, updatedAt }) => (
            <div key={p.id} className="group relative overflow-hidden rounded-2xl border border-line bg-card/40 transition focus-within:border-violet/60 hover:border-violet/50">
              <button onClick={() => onOpen(p.id)} className="block w-full text-left outline-none" aria-label={`Buka project ${p.name}`}>
                <div className="h-40 border-b border-line bg-bg p-3">
                  {stats.latestCanvas
                    ? <MiniPreview nodes={stats.latestCanvas.nodes} edges={stats.latestCanvas.edges} />
                    : stats.latest?.content
                      ? <p className="line-clamp-6 whitespace-pre-line break-words font-mono text-[11px] leading-relaxed text-muted">{stats.latest.content}</p>
                      : <div className="grid h-full place-items-center text-dim"><FolderTree size={28} /></div>}
                </div>
                <div className="px-4 pt-4 font-semibold"><div className="truncate">{p.name}</div></div>
              </button>
              <div className="flex items-center justify-between px-4 pb-4 pt-2 font-mono text-[11.5px] text-dim">
                <span>{stats.folderCount} folder · {stats.fileCount} file · {ago(updatedAt)}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); setMenu(menu === p.id ? null : p.id) }}
                  aria-label={`Menu project ${p.name}`} aria-haspopup="menu" aria-expanded={menu === p.id}
                  className="rounded p-1 hover:bg-card-hi hover:text-ink"
                ><MoreHorizontal size={15} /></button>
              </div>
              {menu === p.id && (
                <div role="menu" className="absolute bottom-12 right-3 z-10 w-40 rounded-xl border border-line bg-card p-1 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <button role="menuitem" onClick={async () => {
                    setMenu(null)
                    const n = await promptDialog({ title: 'Ganti nama project', label: 'Nama project', defaultValue: p.name })
                    if (n) st().renameProject(p.id, n)
                  }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm hover:bg-card-hi"><Pencil size={13} /> Ganti nama</button>
                  <button role="menuitem" onClick={async () => {
                    setMenu(null)
                    const ok = await confirmDialog({
                      title: `Hapus project "${p.name}"?`,
                      message: stats.fileCount || stats.folderCount
                        ? `${stats.folderCount} folder dan ${stats.fileCount} file di dalamnya ikut terhapus. Tindakan ini tidak bisa dibatalkan.`
                        : 'Tindakan ini tidak bisa dibatalkan.',
                      confirmLabel: 'Hapus', danger: true,
                    })
                    if (ok) st().deleteProject(p.id)
                  }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm text-bad hover:bg-card-hi"><Trash2 size={13} /> Hapus</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
