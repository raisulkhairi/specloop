import { useEffect, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { useDocStore } from '../store/useDocStore'
import { Canvas } from '../components/Canvas'
import { Sidebar } from '../components/Sidebar'
import { TopBar } from '../components/TopBar'
import { usePresentation } from '../store/usePresentation'
import { PresentationBar } from '../components/PresentationBar'

function EditorInner({ onHome, onOpen }: { onHome: () => void; onOpen: (id: string) => void }) {
  const [tool, setTool] = useState<'select' | 'hand'>('select')
  const nodes = useDocStore((s) => s.nodes)
  const edges = useDocStore((s) => s.edges)
  const presenting = usePresentation((s) => s.active)

  // presentasi berakhir bila editor ditutup
  useEffect(() => () => usePresentation.getState().stop(), [])

  // autosave (debounce) ke localStorage
  useEffect(() => {
    const t = setTimeout(() => useDocStore.getState().saveCurrent(), 400)
    return () => clearTimeout(t)
  }, [nodes, edges])

  return (
    <div className="flex h-full flex-col">
      {!presenting && <TopBar tool={tool} setTool={setTool} onHome={onHome} onImported={onOpen} />}
      <div className="flex min-h-0 flex-1">
        {!presenting && <Sidebar />}
        <main className="relative min-h-0 min-w-0 flex-1">
          <Canvas tool={tool} />
          <PresentationBar />
          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="text-center">
                <p className="text-lg font-semibold text-ink/80">Kanvas masih kosong</p>
                <p className="mt-1 text-sm text-muted">Drag elemen dari kiri, paste gambar (Ctrl+V), atau paste teks Mermaid / SQL</p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export function Editor(props: { onHome: () => void; onOpen: (id: string) => void }) {
  return (
    <ReactFlowProvider>
      <EditorInner {...props} />
    </ReactFlowProvider>
  )
}
