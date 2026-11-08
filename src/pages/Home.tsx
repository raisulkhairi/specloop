import { useRef } from 'react'
import { Plus, Upload, ArrowRight } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { TEMPLATES, type TemplateId } from '../templates'
import { MiniPreview } from '../components/MiniPreview'
import { alertDialog } from '../lib/dialog'
import { Logo } from '../components/Logo'
import { readJsonFile } from '../lib/exporters'
import { HomePrompt } from '../components/HomePrompt'
import { ProjectList } from '../components/ProjectList'

type Props = { onOpenProject: (projectId: string, docId?: string) => void }

export function Home({ onOpenProject }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  // Mulai / template → project baru berisi satu folder dengan satu file Editor
  const create = (t: TemplateId = 'blank') => {
    const r = useDocStore.getState().createProject({ template: t, name: t === 'blank' ? undefined : TEMPLATES[t].title })
    onOpenProject(r.projectId, r.docId)
  }

  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-4 border-b border-line bg-panel/90 px-5 backdrop-blur">
        <div className="flex items-center gap-2.5"><Logo /><span className="text-[17px] font-bold tracking-tight">Syntext</span></div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (!f) return
          try {
            const data = await readJsonFile(f)
            const st = useDocStore.getState()
            const { projectId, folderId } = st.createProject({ name: data.name, empty: true })
            onOpenProject(projectId, st.importDoc(data, { projectId, folderId }))
          } catch (err) { void alertDialog({ title: 'Import gagal', message: (err as Error).message, tone: 'error' }) }
        }} />
        <button onClick={() => fileRef.current?.click()} className="ml-auto flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 font-mono text-[12.5px] hover:bg-card"><Upload size={14} /> Import</button>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 pb-16 pt-6">
        <h1 className="sr-only">Syntext — editor flowchart dan code block</h1>

        {/* CTA selebar kolom konten: tepi kiri-kanannya sejajar dengan kotak chat & kartu di bawahnya */}
        <button
          onClick={() => create()}
          className="group relative flex h-16 w-full items-center justify-center gap-3 overflow-hidden rounded-[20px] bg-violet text-[18px] font-semibold text-white outline-none transition duration-200 hover:bg-[#6d28d9] focus-visible:ring-2 focus-visible:ring-violet-soft focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          <span className="relative">Mulai</span>
          <ArrowRight size={20} className="relative transition-transform duration-200 group-hover:translate-x-1" />
        </button>

        <div className="mt-6">
          <HomePrompt onOpenProject={onOpenProject} />
        </div>

        <section className="mt-10">
          <h2 className="text-xl font-semibold">Mulai dari template</h2>
          <p className="mt-1 text-sm text-muted">Struktur siap pakai untuk mempercepat kerja.</p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(TEMPLATES) as TemplateId[]).map((t) => (
              <button key={t} onClick={() => create(t)} className="group rounded-2xl border border-line bg-card/40 p-3 text-left transition hover:-translate-y-0.5 hover:border-violet/50 hover:bg-card/70">
                <div className="h-36 rounded-xl border border-line bg-bg p-2">
                  {t === 'blank'
                    ? <div className="grid h-full place-items-center"><div className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-line-hi text-muted"><Plus /></div></div>
                    : <MiniPreview nodes={TEMPLATES[t].nodes} edges={TEMPLATES[t].edges} />}
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="font-semibold">{TEMPLATES[t].title}</span>
                  <span className="font-mono text-[10px] tracking-wider text-dim">{TEMPLATES[t].tag}</span>
                </div>
                <p className="mt-1 truncate text-[13px] text-muted">{TEMPLATES[t].desc}</p>
              </button>
            ))}
          </div>
        </section>

        <ProjectList onOpen={onOpenProject} />
      </main>
    </div>
  )
}
