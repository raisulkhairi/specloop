import { createContext } from 'react'
import { create } from 'zustand'

/** Opens an Editor file from an embed in a Doc (provided by ProjectPage). */
export const EmbedNav = createContext<((docId: string, nodeId?: string) => void) | null>(null)

/** Request to focus a node when the Editor opens (from the "Open in Editor" button on an embed). */
export const useFocusRequest = create<{ nodeId: string | null }>(() => ({ nodeId: null }))
