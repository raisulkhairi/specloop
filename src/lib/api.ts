/** Klien API server Specsight (lihat server/app.ts). Semua path relatif terhadap `.specsight/`. */
import type { FileEvent, TreeEntry } from '../../shared/fileApi'

export type ServerInfo = { dir: string; project: string; version: string }

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

const q = (path: string) => `?path=${encodeURIComponent(path)}`
const JSON_HEADERS = { 'content-type': 'application/json' }

async function ok(res: Response): Promise<Response> {
  if (res.ok) return res
  let msg = `Permintaan gagal (${res.status})`
  try { msg = ((await res.json()) as { error?: string }).error ?? msg } catch { /* bukan JSON */ }
  throw new ApiError(msg, res.status)
}
const json = async <T,>(p: Promise<Response>): Promise<T> => (await ok(await p)).json() as Promise<T>

export const getInfo = () => json<ServerInfo>(fetch('/api/info'))
export const getTree = () => json<TreeEntry[]>(fetch('/api/tree'))
export const readFile = (path: string) => json<{ content: string; version: string }>(fetch(`/api/file${q(path)}`))

export async function writeFile(path: string, content: string, baseVersion: string | null): Promise<{ ok: true; version: string } | { ok: false; content: string | null; version: string | null }> {
  const res = await fetch(`/api/file${q(path)}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ content, baseVersion }) })
  if (res.status === 409) return { ok: false, ...((await res.json()) as { content: string | null; version: string | null }) }
  return { ok: true, ...((await (await ok(res)).json()) as { version: string }) }
}

export const removePath = async (path: string) => { await ok(await fetch(`/api/file${q(path)}`, { method: 'DELETE' })) }
export const makeFolder = async (path: string) => { await ok(await fetch('/api/folder', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ path }) })) }
export const movePath = (from: string, to: string) => json<{ rewritten: string[] }>(fetch('/api/move', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ from, to }) }))

export const assetUrl = (name: string) => `/api/assets/${encodeURIComponent(name)}`
export const putAsset = async (name: string, blob: Blob) => { await ok(await fetch(assetUrl(name), { method: 'PUT', body: blob, headers: { 'content-type': blob.type || 'application/octet-stream' } })) }

/** Event perubahan file (SSE). `onReconnect` dipanggil saat koneksi pulih, supaya pemanggil menyamakan ulang state. */
export function subscribe(onEvent: (e: FileEvent) => void, onReconnect?: () => void): () => void {
  const es = new EventSource('/api/events')
  let lost = false
  es.onmessage = (m) => { try { onEvent(JSON.parse(m.data) as FileEvent) } catch { /* abaikan event rusak */ } }
  es.onerror = () => { lost = true }
  es.onopen = () => { if (lost) { lost = false; onReconnect?.() } }
  return () => es.close()
}
