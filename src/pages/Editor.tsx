import { useEffect, useState } from 'react'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { Sparkles, TerminalSquare } from 'lucide-react'
import { useDocStore } from '../store/useDocStore'
import { Canvas } from '../components/Canvas'
import { Sidebar } from '../components/Sidebar'
import { TopBar } from '../components/TopBar'
import { AgentPanel } from '../components/AgentPanel'
import { TerminalPanel } from '../components/TerminalPanel'
import { useAgent } from '../agent/useAgent'
import { takePendingPrompt } from '../store/pendingPrompt'
import { addImagesToCanvas } from '../lib/insertImages'
import { usePresentation } from '../store/usePresentation'
import { PresentationBar } from '../components/PresentationBar'

function EditorInner({ onHome, onOpen }: { onHome: () => void; onOpen: (id: string) => void }) {
  const [tool, setTool] = useState<'select' | 'hand'>('select')
  const [agentOpen, setAgentOpen] = useState(false)
  const [termOpen, setTermOpen] = useState(false)
  const agent = useAgent()
  const nodes = useDocStore((s) => s.nodes)
  const edges = useDocStore((s) => s.edges)
  const currentId = useDocStore((s) => s.currentId)
  const { screenToFlowPosition } = useReactFlow()
  const presenting = usePresentation((s) => s.active)

  // Prompt dari kotak chat Home: tempel gambar (jika ada) lalu kirim ke AI Agent — sekali saja
  useEffect(() => {
    if (!agent.loaded || !currentId) return
    const p = takePendingPrompt(currentId)
    if (!p) return
    setAgentOpen(true)
    ;(async () => {
      if (p.files.length) {
        const el = document.querySelector('.react-flow')?.getBoundingClientRect()
        const center = el ? screenToFlowPosition({ x: el.x + el.width / 2, y: el.y + el.height / 2 }) : { x: 0, y: 0 }
        await addImagesToCanvas(p.files, center) // gambar baru otomatis terpilih → ikut dikirim ke AI
      }
      agent.send(p.text)
    })()
  }, [agent.loaded, currentId, agent, screenToFlowPosition])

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
        <div className="flex min-w-0 flex-1 flex-col">
        <main className="relative min-h-0 min-w-0 flex-1">
          <Canvas tool={tool} />
          <PresentationBar />
          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="text-center">
                <p className="text-lg font-semibold text-ink/80">Kanvas masih kosong</p>
                <p className="mt-1 text-sm text-muted">Drag elemen dari kiri, paste gambar (Ctrl+V), atau minta AI Agent di kanan ✨</p>
              </div>
            </div>
          )}
          {!termOpen && !presenting && (
            <button onClick={() => setTermOpen(true)} className="absolute bottom-4 left-4 z-10 flex items-center gap-2 cursor-pointer rounded-full border border-line bg-panel px-3 py-2 text-sm font-semibold shadow transition hover:bg-card-hi" title="Buka terminal Claude Code">
              <TerminalSquare size={16} /> Terminal
            </button>
          )}
          {!agentOpen && !presenting && (
            <button onClick={() => setAgentOpen(true)} className="grad glow absolute right-4 top-4 flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white">
              <Sparkles size={16} /> AI Agent
            </button>
          )}
        </main>
        {/* disembunyikan (bukan di-unmount) saat presentasi supaya sesi terminal tetap hidup */}
        {termOpen && <div className={presenting ? 'hidden' : 'contents'}><TerminalPanel onClose={() => setTermOpen(false)} /></div>}
        </div>
        {agentOpen && !presenting && <AgentPanel agent={agent} onCollapse={() => setAgentOpen(false)} />}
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
