import { createStore, del, get, set } from 'idb-keyval'
import type { ChatState } from '../types'

/** Riwayat chat agent per dokumen di IndexedDB (bisa berisi gambar base64). */
// nama IndexedDB lama (sebelum rename ke Syntext) dipertahankan supaya riwayat chat tidak hilang
const chats = createStore('canva-flow-chats', 'chats')

export const emptyChat = (): ChatState => ({ api: [], items: [] })
export const loadChat = async (docId: string) => (await get<ChatState>(docId, chats)) ?? emptyChat()
export const saveChat = (docId: string, chat: ChatState) => set(docId, chat, chats)
export const deleteChat = (docId: string) => del(docId, chats)
