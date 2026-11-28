import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkDir } from './check'

let dir: string
beforeEach(async () => { dir = join(await mkdtemp(join(tmpdir(), 'syntext-check-')), '.syntext'); await mkdir(join(dir, 'flows'), { recursive: true }) })
afterEach(async () => { await rm(join(dir, '..'), { recursive: true, force: true }) })

describe('checkDir', () => {
  it('file valid → tidak ada temuan', async () => {
    await writeFile(join(dir, 'flows/a.canvas.json'), JSON.stringify({ nodes: [{ id: 'x', type: 'shape', data: { shape: 'process', label: 'X' } }], edges: [] }))
    await writeFile(join(dir, 'prd.md'), '# PRD\n\n```embed\ndoc: flows/a.canvas.json\nnode: x\n```\n')
    expect(await checkDir(dir)).toEqual([])
  })
  it('JSON rusak → error dengan baris; warning normalisasi → warning', async () => {
    await writeFile(join(dir, 'rusak.canvas.json'), '{\n  "nodes": [\n  oops\n}')
    await writeFile(join(dir, 'aneh.canvas.json'), JSON.stringify({ nodes: [{ id: 'a', type: 'gizmo' }], edges: [] }))
    const r = await checkDir(dir)
    expect(r).toContainEqual(expect.objectContaining({ path: 'rusak.canvas.json', level: 'error', message: expect.stringContaining('baris 3') }))
    expect(r).toContainEqual(expect.objectContaining({ path: 'aneh.canvas.json', level: 'warning', message: expect.stringContaining('gizmo') }))
  })
  it('embed ke file/node yang tidak ada → error; konten tak didukung → warning', async () => {
    await writeFile(join(dir, 'flows/a.canvas.json'), JSON.stringify({ nodes: [], edges: [] }))
    await writeFile(join(dir, 'prd.md'), '```embed\ndoc: flows/hilang.canvas.json\n```\n\n```embed\ndoc: flows/a.canvas.json\nnode: zz\n```\n\n![x](a.png)\n')
    const r = await checkDir(dir)
    expect(r.filter((x) => x.level === 'error').map((x) => x.message)).toEqual([
      expect.stringContaining('flows/hilang.canvas.json'), expect.stringContaining('zz'),
    ])
    expect(r).toContainEqual(expect.objectContaining({ path: 'prd.md', level: 'warning', message: expect.stringContaining('gambar') }))
  })
})
