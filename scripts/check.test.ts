import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkDir } from './check'

let dir: string
beforeEach(async () => { dir = join(await mkdtemp(join(tmpdir(), 'specsight-check-')), '.specsight'); await mkdir(join(dir, 'flows'), { recursive: true }) })
afterEach(async () => { await rm(join(dir, '..'), { recursive: true, force: true }) })

describe('checkDir', () => {
  it('a flow that stops before an end → warning naming the node', async () => {
    await writeFile(join(dir, 'flows/g.canvas.json'), JSON.stringify({ nodes: [
      { id: 'start', type: 'shape', data: { shape: 'terminal', label: 'Start' } },
      { id: 'qris', type: 'shape', data: { shape: 'process', label: 'Open QRIS page' } },
    ], edges: [{ source: 'start', target: 'qris' }] }))
    const r = await checkDir(dir)
    expect(r).toEqual([expect.objectContaining({ path: 'flows/g.canvas.json', level: 'warning', message: expect.stringContaining('Flow stops at "qris"') })])
  })
  it('positioned nodes drawn on top of each other → warning; members inside their frame are fine', async () => {
    await writeFile(join(dir, 'flows/o.canvas.json'), JSON.stringify({ nodes: [
      { id: 'title', type: 'text', position: { x: 0, y: 0 }, data: { text: 'API Express Purchase — /api/express-purchase/v1', fontSize: 28 } },
      { id: 'note', type: 'sticky', position: { x: 560, y: 0 }, data: { text: 'x' } },
      { id: 'ok', type: 'sticky', position: { x: 0, y: 400 }, data: { text: 'y' } },
      { id: 'grp', type: 'frame', position: { x: 0, y: 380 }, width: 400, height: 300, data: { title: 'G', members: ['ok'] } },
      { id: 'later', type: 'sticky', data: { text: 'no position' } },
    ], edges: [] }))
    const r = (await checkDir(dir)).filter((x) => x.message.includes('overlaps'))
    expect(r).toEqual([expect.objectContaining({ path: 'flows/o.canvas.json', level: 'warning', message: expect.stringMatching(/"title".*"note"|"note".*"title"/) })])
  })
  it('valid files → no findings', async () => {
    await writeFile(join(dir, 'flows/a.canvas.json'), JSON.stringify({ nodes: [{ id: 'x', type: 'shape', data: { shape: 'process', label: 'X' } }], edges: [] }))
    await writeFile(join(dir, 'prd.md'), '# PRD\n\n```embed\ndoc: flows/a.canvas.json\nnode: x\n```\n')
    expect(await checkDir(dir)).toEqual([])
  })
  it('broken JSON → error with line; normalization warning → warning', async () => {
    await writeFile(join(dir, 'broken.canvas.json'), '{\n  "nodes": [\n  oops\n}')
    await writeFile(join(dir, 'weird.canvas.json'), JSON.stringify({ nodes: [{ id: 'a', type: 'gizmo' }], edges: [] }))
    const r = await checkDir(dir)
    expect(r).toContainEqual(expect.objectContaining({ path: 'broken.canvas.json', level: 'error', message: expect.stringContaining('line 3') }))
    expect(r).toContainEqual(expect.objectContaining({ path: 'weird.canvas.json', level: 'warning', message: expect.stringContaining('gizmo') }))
  })
  it('embed of a missing file/node → error; unsupported content → error (lost if the Doc is edited)', async () => {
    await writeFile(join(dir, 'flows/a.canvas.json'), JSON.stringify({ nodes: [], edges: [] }))
    await writeFile(join(dir, 'prd.md'), '```embed\ndoc: flows/missing.canvas.json\n```\n\n```embed\ndoc: flows/a.canvas.json\nnode: zz\n```\n\n![x](a.png)\n')
    const r = await checkDir(dir)
    expect(r.filter((x) => x.level === 'error').map((x) => x.message)).toEqual([
      expect.stringContaining('flows/missing.canvas.json'), expect.stringContaining('zz'), expect.stringContaining('image'),
    ])
  })
})
