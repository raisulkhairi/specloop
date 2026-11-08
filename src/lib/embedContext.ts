import { createContext } from 'react'
import { create } from 'zustand'

/** Membuka file Editor dari embed di Doc (diisi ProjectPage). */
export const EmbedNav = createContext<((docId: string, nodeId?: string) => void) | null>(null)

/** Permintaan fokus ke sebuah node saat Editor dibuka (dari tombol "Buka di Editor" pada embed). */
export const useFocusRequest = create<{ nodeId: string | null }>(() => ({ nodeId: null }))
