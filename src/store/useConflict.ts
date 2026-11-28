/**
 * Bentrok edit: file yang terbuka diubah dari luar (mis. oleh Claude) saat developer punya edit yang belum
 * tersimpan. Versi disk yang ditampilkan, tetapi edit developer disimpan di sini (dan di clipboard) sampai
 * developer memutuskan: pakai edit sendiri (menimpa disk; versi disk tetap ada di .history), salin, atau abaikan.
 */
import { create } from 'zustand'
import { readFile, writeFile } from '../lib/api'
import { copyText } from '../lib/sync'
import { useDocStore } from './useDocStore'

export type Conflict = { path: string; kind: 'canvas' | 'doc'; mine: string }

type State = {
  current: Conflict | null
  /** naik setiap kali edit developer dipakai ulang → Doc yang terbuka memuat ulang filenya */
  restored: { path: string; n: number } | null
}

export const useConflict = create<State>(() => ({ current: null, restored: null }))

export async function reportConflict(c: Conflict): Promise<void> {
  await copyText(c.mine)
  useConflict.setState({ current: c })
}

export const dismissConflict = () => useConflict.setState({ current: null })

/** Isi disk sekarang (null = file sudah tidak ada). */
export async function diskText(path: string): Promise<{ content: string | null; version: string | null }> {
  try { return await readFile(path) } catch (err) {
    if ((err as { status?: number }).status === 404) return { content: null, version: null }
    throw err
  }
}

/** Tulis edit developer di atas versi disk terbaru. false = disk berubah lagi di tengah jalan (coba lagi). */
export async function keepMine(): Promise<boolean> {
  const c = useConflict.getState().current
  if (!c) return false
  const disk = await diskText(c.path)
  const r = await writeFile(c.path, c.mine, disk.version)
  if (!r.ok) return false
  useConflict.setState((s) => ({ current: null, restored: { path: c.path, n: (s.restored?.n ?? 0) + 1 } }))
  const st = useDocStore.getState()
  if (c.kind === 'canvas' && st.currentId === c.path) await st.applyExternal(r.version)
  return true
}
