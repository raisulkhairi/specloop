import { useEffect } from 'react'
import type { AppEdge, AppNode } from '../types'
import { useDocStore } from './useDocStore'
import { useFiles } from './useFiles'

const NONE: never[] = []

/**
 * Latest nodes & edges of a canvas file (for embeds in a Doc): the editor state if that file is open,
 * otherwise the file content from the server (cached, reloaded when the file changes).
 */
export function useCanvasSource(path: string | null): { nodes: AppNode[]; edges: AppEdge[]; exists: boolean; loading: boolean; error: string | null } {
  const live = useDocStore((s) => (path && s.currentId === path && s.status === 'ready' ? s : null))
  const exists = useFiles((s) => !!path && s.tree.some((e) => e.path === path && e.kind === 'canvas'))
  const cached = useFiles((s) => (path ? s.canvases[path] : undefined))
  useEffect(() => { if (path && exists && !live && !cached) void useFiles.getState().loadCanvas(path) }, [path, exists, live, cached])
  if (live) return { nodes: live.nodes, edges: live.edges, exists: true, loading: false, error: null }
  if (!cached) return { nodes: NONE, edges: NONE, exists, loading: exists, error: null }
  if ('error' in cached) return { nodes: NONE, edges: NONE, exists, loading: false, error: cached.error }
  return { nodes: cached.nodes, edges: cached.edges, exists, loading: false, error: null }
}
