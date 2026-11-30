import { expect, it, vi } from 'vitest'
import type { TreeEntry } from '../../shared/fileApi'

const MIN = JSON.stringify({ nodes: [
  { id: 'a', type: 'shape', data: { shape: 'terminal', label: 'A' } },
  { id: 'b', type: 'shape', data: { shape: 'process', label: 'B' } },
  { id: 'c', type: 'shape', data: { shape: 'terminal', label: 'C' } },
], edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }] })

const doc = (path: string, version: string): TreeEntry => ({ path, kind: 'doc', name: path, mtime: 0, version })
let tree: TreeEntry[] = [doc('prd.md', '1'), doc('lama.md', '1')]
let reconnect: (() => void) | undefined

vi.mock('../lib/api', () => ({
  readFile: vi.fn(async () => ({ content: MIN, version: 'v1' })),
  getInfo: vi.fn(async () => ({ dir: '/x/.specsight', project: 'x', version: '0' })),
  getTree: vi.fn(async () => tree),
  subscribe: vi.fn((_on: unknown, onReconnect: () => void) => { reconnect = onReconnect; return () => {} }),
}))
const { useFiles, onFileEvent } = await import('./useFiles')

it('embed: node tanpa posisi ditata (tidak bertumpuk di 0,0) tanpa menulis file', async () => {
  await useFiles.getState().loadCanvas('flows/x.canvas.json')
  const c = useFiles.getState().canvases['flows/x.canvas.json']
  if (!c || 'error' in c) throw new Error('gagal dimuat')
  expect(new Set(c.nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(3)
})

it('SSE tersambung ulang → perubahan yang terlewat dikirim sebagai event', async () => {
  await useFiles.getState().load()
  const seen: unknown[] = []
  const off = onFileEvent((e) => seen.push(e))
  tree = [doc('prd.md', '2')]
  reconnect!()
  await vi.waitFor(() => expect(seen).toEqual([{ type: 'changed', path: 'prd.md', version: '2' }, { type: 'removed', path: 'lama.md' }]))
  off()
})
