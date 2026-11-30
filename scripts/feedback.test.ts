import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectFeedback, formatFeedback, markSeen } from './feedback'

let dir: string
beforeEach(async () => { dir = join(await mkdtemp(join(tmpdir(), 'specsight-fb-')), '.specsight'); await mkdir(join(dir, 'flows'), { recursive: true }) })
afterEach(async () => { await rm(join(dir, '..'), { recursive: true, force: true }) })

const canvas = (comments: { id: string; target?: string; text: string; resolved?: boolean }[]) => JSON.stringify({
  nodes: [
    { id: 'valid', type: 'shape', data: { shape: 'process', label: 'Validasi email' } },
    ...comments.map((c) => ({ id: c.id, type: 'comment', data: { target: c.target, resolved: !!c.resolved, thread: [{ id: 'm1', text: c.text, at: 0 }] } })),
  ],
  edges: [],
}, null, 2)

describe('collectFeedback', () => {
  it('mengumpulkan komentar terbuka per file kanvas', async () => {
    await writeFile(join(dir, 'flows/login.canvas.json'), canvas([{ id: 'c1', target: 'valid', text: 'Tambah cek domain' }, { id: 'c2', text: 'beres', resolved: true }]))
    const r = await collectFeedback(dir)
    expect(r.comments).toEqual([{ path: 'flows/login.canvas.json', items: [expect.objectContaining({ id: 'c1', targetLabel: 'Validasi email' })] }])
    expect(formatFeedback(r)).toContain('"Validasi email"')
    expect(formatFeedback(r)).toContain('Tambah cek domain')
  })
  it('perubahan sejak markSeen: diubah, baru, dihapus — dengan diff', async () => {
    await writeFile(join(dir, 'prd.md'), '# PRD\n\nsatu\n')
    await writeFile(join(dir, 'lama.md'), 'x\n')
    expect((await collectFeedback(dir)).firstRun).toBe(true)
    await markSeen(dir)
    expect((await collectFeedback(dir)).changes).toEqual([])
    await writeFile(join(dir, 'prd.md'), '# PRD\n\ndua\n')
    await writeFile(join(dir, 'baru.md'), 'hai\n')
    await rm(join(dir, 'lama.md'))
    const r = await collectFeedback(dir)
    expect(r.firstRun).toBe(false)
    expect(r.changes).toEqual([
      { path: 'baru.md', status: 'added', diff: expect.stringContaining('+ hai') },
      { path: 'prd.md', status: 'changed', diff: expect.stringContaining('- satu\n+ dua') },
      { path: 'lama.md', status: 'removed', diff: '' },
    ])
  })
  it('tidak ada apa-apa → pesan singkat', async () => {
    await markSeen(dir)
    expect(formatFeedback(await collectFeedback(dir))).toContain('Tidak ada komentar terbuka')
  })
})
