import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFileStore, ExistsError, NotFound, PathError, type FileStore } from './files.ts'

let root: string, outside: string, s: FileStore
beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), 'specsight-files-'))
  root = join(base, '.specsight'); outside = join(base, 'outside')
  await mkdir(root); await mkdir(outside)
  s = createFileStore(root)
})
afterEach(async () => { await rm(join(root, '..'), { recursive: true, force: true }) })

const ok = (r: Awaited<ReturnType<FileStore['write']>>) => { if (!('version' in r)) throw new Error('conflict'); return r.version }

describe('resolve', () => {
  it('rejects paths outside the root, absolute, .., dotfiles, NUL, and symlinks pointing outside', async () => {
    await symlink(outside, join(root, 'link-out'))
    for (const p of ['../x.md', '/etc/passwd', 'a/../../x.md', '.history/a', 'a/.hidden.md', 'link-out/x.md', 'a\0b.md', '', 'a//b.md']) {
      expect(() => s.resolve(p), p).toThrow(PathError)
    }
  })
  it('rejects the top-level images folder (its files would be hidden from the tree)', async () => {
    for (const p of ['assets', 'assets/x.md', 'assets/sub/y.canvas.json']) expect(() => s.resolve(p), p).toThrow(PathError)
    ok(await s.write('docs/assets/x.md', 'nested is fine', null))
    await s.mkdir('flows')
    await expect(s.move('flows', 'assets')).rejects.toBeInstanceOf(PathError)
  })
  it('accepts normal paths inside the root', () => {
    expect(s.resolve('flows/login.canvas.json')).toBe(join(root, 'flows', 'login.canvas.json'))
  })
})

describe('read/write', () => {
  it('new write (baseVersion null) → version; again with null → conflict holding the disk content', async () => {
    const v = ok(await s.write('a.md', 'one', null))
    expect(v).toBe(s.version('one'))
    expect(await s.read('a.md')).toEqual({ content: 'one', version: v })
    expect(await s.write('a.md', 'two', null)).toEqual({ conflict: { content: 'one', version: v } })
  })
  it('write with a stale baseVersion → conflict, file unchanged', async () => {
    const v1 = ok(await s.write('a.md', 'one', null))
    ok(await s.write('a.md', 'two', v1))
    expect(await s.write('a.md', 'three', v1)).toMatchObject({ conflict: { content: 'two' } })
    expect(await readFile(join(root, 'a.md'), 'utf8')).toBe('two')
  })
  it('two concurrent writes with the same baseVersion → only one succeeds (review finding I1)', async () => {
    const v = ok(await s.write('a.md', 'initial', null))
    const [r1, r2] = await Promise.all([s.write('a.md', 'tab one', v), s.write('a.md', 'tab two', v)])
    expect([r1, r2].filter((r) => 'version' in r)).toHaveLength(1)
    const winner = 'version' in r1 ? 'tab one' : 'tab two'
    expect(await readFile(join(root, 'a.md'), 'utf8')).toBe(winner)
  })
  it('creates parent folders; no temp files are left behind', async () => {
    ok(await s.write('x/y/z.md', 'content', null))
    expect(await readdir(join(root, 'x/y'))).toEqual(['z.md'])
  })
  it('reading a missing file → NotFound', async () => {
    await expect(s.read('missing.md')).rejects.toBeInstanceOf(NotFound)
  })
  it('every overwrite creates a backup; at most 20 per file', async () => {
    let v = ok(await s.write('a.md', 'v0', null))
    for (let i = 1; i < 25; i++) v = ok(await s.write('a.md', `v${i}`, v))
    const kept = (await readdir(join(root, '.history/a.md'))).sort()
    expect(kept).toHaveLength(20)
    expect(await readFile(join(root, '.history/a.md', kept.at(-1)!), 'utf8')).toBe('v23')
  })
  it('paths with spaces and unicode can be written, read, and moved', async () => {
    ok(await s.write('docs/plan ü.md', 'hello', null))
    expect((await s.read('docs/plan ü.md')).content).toBe('hello')
    await s.move('docs/plan ü.md', 'docs/plan final.md')
    expect((await s.read('docs/plan final.md')).content).toBe('hello')
  })
})

describe('tree', () => {
  it('only .canvas.json, .md, and folders; no assets/.history/dotfiles', async () => {
    await mkdir(join(root, 'flows')); await mkdir(join(root, 'assets')); await mkdir(join(root, '.history'))
    await writeFile(join(root, 'flows/login.canvas.json'), '{}')
    await writeFile(join(root, 'prd.md'), '# PRD')
    await writeFile(join(root, 'notes.txt'), 'x')
    await writeFile(join(root, '.runtime.json'), '{}')
    await writeFile(join(root, 'assets/img.png'), 'x')
    const t = await s.tree()
    expect(t.map((e) => [e.path, e.kind, e.name])).toEqual([
      ['flows', 'folder', 'flows'],
      ['flows/login.canvas.json', 'canvas', 'login'],
      ['prd.md', 'doc', 'prd'],
    ])
    expect(t[2].version).toBe(s.version('# PRD'))
  })
})

describe('mkdir/remove/move', () => {
  beforeEach(async () => {
    ok(await s.write('flows/login.canvas.json', '{"nodes":[]}', null))
    ok(await s.write('prd.md', '```embed\ndoc: flows/login.canvas.json\n```\n', null))
    ok(await s.write('other.canvas.json', JSON.stringify({ nodes: [{ type: 'comment', data: { text: '#/f/flows/login.canvas.json?node=a' } }] }), null))
    ok(await s.write('loose.md', 'no references', null))
  })
  it('moving a folder rewrites references in other files (md & canvas) and reports them', async () => {
    expect((await s.move('flows', 'flows2')).rewritten.sort()).toEqual(['other.canvas.json', 'prd.md'])
    expect((await s.read('prd.md')).content).toContain('doc: flows2/login.canvas.json')
    expect((await s.read('other.canvas.json')).content).toContain('#/f/flows2/login.canvas.json?node=a')
    expect((await s.read('loose.md')).content).toBe('no references')
    // rewrites are backed up too
    expect(await readdir(join(root, '.history/prd.md'))).toHaveLength(1)
  })
  it('moving a single file also rewrites references', async () => {
    expect((await s.move('flows/login.canvas.json', 'signin.canvas.json')).rewritten.sort()).toEqual(['other.canvas.json', 'prd.md'])
  })
  it('moving onto an existing target → rejected', async () => {
    await expect(s.move('prd.md', 'loose.md')).rejects.toBeInstanceOf(ExistsError)
  })
  it('moving a folder into itself → rejected', async () => {
    await expect(s.move('flows', 'flows/sub')).rejects.toBeInstanceOf(PathError)
  })
  it('removes files & folders; missing ones → NotFound', async () => {
    expect(await s.remove('prd.md')).toEqual({ folder: false })
    expect(await s.remove('flows')).toEqual({ folder: true })
    await expect(s.read('flows/login.canvas.json')).rejects.toBeInstanceOf(NotFound)
    await expect(s.remove('flows')).rejects.toBeInstanceOf(NotFound)
  })
  it('mkdir creates an empty folder that shows in the tree', async () => {
    await s.mkdir('new/inner')
    expect((await s.tree()).filter((e) => e.kind === 'folder').map((e) => e.path)).toEqual(['flows', 'new', 'new/inner'])
  })
})

describe('assets', () => {
  it('putAsset then readAsset returns the same bytes', async () => {
    const data = Buffer.from([1, 2, 3, 255])
    await s.putAsset('img_a1.png', data)
    expect(Buffer.compare(await s.readAsset('img_a1.png'), data)).toBe(0)
  })
  it('invalid asset name → PathError', async () => {
    for (const n of ['../x.png', 'a.exe', 'a/b.png', '.png']) await expect(s.putAsset(n, Buffer.from('x')), n).rejects.toBeInstanceOf(PathError)
  })
})
