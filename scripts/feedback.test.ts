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
    { id: 'valid', type: 'shape', data: { shape: 'process', label: 'Validate email' } },
    ...comments.map((c) => ({ id: c.id, type: 'comment', data: { target: c.target, resolved: !!c.resolved, thread: [{ id: 'm1', text: c.text, at: 0 }] } })),
  ],
  edges: [],
}, null, 2)

describe('collectFeedback', () => {
  it('collects open comments per canvas file', async () => {
    await writeFile(join(dir, 'flows/login.canvas.json'), canvas([{ id: 'c1', target: 'valid', text: 'Add domain check' }, { id: 'c2', text: 'done', resolved: true }]))
    const r = await collectFeedback(dir)
    expect(r.comments).toEqual([{ path: 'flows/login.canvas.json', items: [expect.objectContaining({ id: 'c1', targetLabel: 'Validate email' })] }])
    expect(formatFeedback(r)).toContain('"Validate email"')
    expect(formatFeedback(r)).toContain('Add domain check')
  })
  it('changes since markSeen: changed, added, removed — with diff', async () => {
    await writeFile(join(dir, 'prd.md'), '# PRD\n\none\n')
    await writeFile(join(dir, 'old.md'), 'x\n')
    expect((await collectFeedback(dir)).firstRun).toBe(true)
    await markSeen(dir)
    expect((await collectFeedback(dir)).changes).toEqual([])
    await writeFile(join(dir, 'prd.md'), '# PRD\n\ntwo\n')
    await writeFile(join(dir, 'new.md'), 'hi\n')
    await rm(join(dir, 'old.md'))
    const r = await collectFeedback(dir)
    expect(r.firstRun).toBe(false)
    expect(r.changes).toEqual([
      { path: 'new.md', status: 'added', diff: expect.stringContaining('+ hi') },
      { path: 'prd.md', status: 'changed', diff: expect.stringContaining('- one\n+ two') },
      { path: 'old.md', status: 'removed', diff: '' },
    ])
  })
  it('nothing to report → short message', async () => {
    await markSeen(dir)
    expect(formatFeedback(await collectFeedback(dir))).toContain('No open comments')
  })
})
