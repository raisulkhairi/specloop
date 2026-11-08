import { useCallback } from 'react'
import { useReactFlow } from '@xyflow/react'
import { importMermaid } from './importMermaid'
import { toast } from '../components/Toast'

/** Impor teks Mermaid lalu beri tahu user dan arahkan kamera ke hasilnya. Mengembalikan pesan error bila gagal. */
export function useMermaidImport() {
  const { fitView } = useReactFlow()
  return useCallback((text: string, at?: { x: number; y: number }): string | null => {
    const r = importMermaid(text, { at })
    if (!r.ok) return r.error
    toast(`Diimpor · ${r.summary}${r.warnings.length ? ` · ${r.warnings.join('; ')}` : ''}`, r.warnings.length ? 'info' : 'success')
    setTimeout(() => fitView({ nodes: r.nodeIds.map((id) => ({ id })), padding: 0.2, duration: 400, maxZoom: 1 }), 60)
    return null
  }, [fitView])
}
