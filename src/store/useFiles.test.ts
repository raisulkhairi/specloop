import { expect, it, vi } from 'vitest'

const MIN = JSON.stringify({ nodes: [
  { id: 'a', type: 'shape', data: { shape: 'terminal', label: 'A' } },
  { id: 'b', type: 'shape', data: { shape: 'process', label: 'B' } },
  { id: 'c', type: 'shape', data: { shape: 'terminal', label: 'C' } },
], edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }] })

vi.mock('../lib/api', () => ({ readFile: vi.fn(async () => ({ content: MIN, version: 'v1' })) }))
const { useFiles } = await import('./useFiles')

it('embed: node tanpa posisi ditata (tidak bertumpuk di 0,0) tanpa menulis file', async () => {
  await useFiles.getState().loadCanvas('flows/x.canvas.json')
  const c = useFiles.getState().canvases['flows/x.canvas.json']
  if (!c || 'error' in c) throw new Error('gagal dimuat')
  expect(new Set(c.nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(3)
})
