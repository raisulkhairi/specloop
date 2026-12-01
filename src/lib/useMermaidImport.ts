import { useCallback } from 'react'
import { useReactFlow } from '@xyflow/react'
import { importMermaid } from './importMermaid'
import { toast } from '../components/Toast'

/** Import Mermaid text, then notify the user and move the camera to the result. Returns an error message on failure. */
export function useMermaidImport() {
  const { fitView } = useReactFlow()
  return useCallback((text: string, at?: { x: number; y: number }): string | null => {
    const r = importMermaid(text, { at })
    if (!r.ok) return r.error
    toast(`Imported · ${r.summary}${r.warnings.length ? ` · ${r.warnings.join('; ')}` : ''}`, r.warnings.length ? 'info' : 'success')
    setTimeout(() => fitView({ nodes: r.nodeIds.map((id) => ({ id })), padding: 0.2, duration: 400, maxZoom: 1 }), 60)
    return null
  }, [fitView])
}
