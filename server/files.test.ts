import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFileStore, ExistsError, NotFound, PathError, type FileStore } from './files.ts'

let root: string, outside: string, s: FileStore
beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), 'specsight-files-'))
  root = join(base, '.specsight'); outside = join(base, 'luar')
  await mkdir(root); await mkdir(outside)
  s = createFileStore(root)
})
afterEach(async () => { await rm(join(root, '..'), { recursive: true, force: true }) })

const ok = (r: Awaited<ReturnType<FileStore['write']>>) => { if (!('version' in r)) throw new Error('konflik'); return r.version }

describe('resolve', () => {
  it('menolak path keluar root, absolut, .., dotfile, NUL, dan symlink ke luar', async () => {
    await symlink(outside, join(root, 'link-out'))
    for (const p of ['../x.md', '/etc/passwd', 'a/../../x.md', '.history/a', 'a/.hidden.md', 'link-out/x.md', 'a\0b.md', '', 'a//b.md']) {
      expect(() => s.resolve(p), p).toThrow(PathError)
    }
  })
  it('path normal di dalam root diterima', () => {
    expect(s.resolve('flows/login.canvas.json')).toBe(join(root, 'flows', 'login.canvas.json'))
  })
})

describe('read/write', () => {
  it('write baru (baseVersion null) → versi; ulang dengan null → konflik berisi isi disk', async () => {
    const v = ok(await s.write('a.md', 'satu', null))
    expect(v).toBe(s.version('satu'))
    expect(await s.read('a.md')).toEqual({ content: 'satu', version: v })
    expect(await s.write('a.md', 'dua', null)).toEqual({ conflict: { content: 'satu', version: v } })
  })
  it('write dengan baseVersion basi → conflict, file tidak berubah', async () => {
    const v1 = ok(await s.write('a.md', 'satu', null))
    ok(await s.write('a.md', 'dua', v1))
    expect(await s.write('a.md', 'tiga', v1)).toMatchObject({ conflict: { content: 'dua' } })
    expect(await readFile(join(root, 'a.md'), 'utf8')).toBe('dua')
  })
  it('dua penulisan bersamaan dengan baseVersion sama → hanya satu yang berhasil (temuan review I1)', async () => {
    const v = ok(await s.write('a.md', 'awal', null))
    const [r1, r2] = await Promise.all([s.write('a.md', 'tab satu', v), s.write('a.md', 'tab dua', v)])
    expect([r1, r2].filter((r) => 'version' in r)).toHaveLength(1)
    const winner = 'version' in r1 ? 'tab satu' : 'tab dua'
    expect(await readFile(join(root, 'a.md'), 'utf8')).toBe(winner)
  })
  it('folder induk dibuat; tidak ada file sementara tertinggal', async () => {
    ok(await s.write('x/y/z.md', 'isi', null))
    expect(await readdir(join(root, 'x/y'))).toEqual(['z.md'])
  })
  it('baca file yang tidak ada → NotFound', async () => {
    await expect(s.read('tidak.md')).rejects.toBeInstanceOf(NotFound)
  })
  it('setiap penimpaan membuat cadangan; maksimal 20 per file', async () => {
    let v = ok(await s.write('a.md', 'v0', null))
    for (let i = 1; i < 25; i++) v = ok(await s.write('a.md', `v${i}`, v))
    const kept = (await readdir(join(root, '.history/a.md'))).sort()
    expect(kept).toHaveLength(20)
    expect(await readFile(join(root, '.history/a.md', kept.at(-1)!), 'utf8')).toBe('v23')
  })
  it('path ber-spasi dan unicode bisa ditulis, dibaca, dan di-move', async () => {
    ok(await s.write('dokumen/rencana ü.md', 'halo', null))
    expect((await s.read('dokumen/rencana ü.md')).content).toBe('halo')
    await s.move('dokumen/rencana ü.md', 'dokumen/rencana final.md')
    expect((await s.read('dokumen/rencana final.md')).content).toBe('halo')
  })
})

describe('tree', () => {
  it('hanya .canvas.json, .md, dan folder; tanpa assets/.history/dotfile', async () => {
    await mkdir(join(root, 'flows')); await mkdir(join(root, 'assets')); await mkdir(join(root, '.history'))
    await writeFile(join(root, 'flows/login.canvas.json'), '{}')
    await writeFile(join(root, 'prd.md'), '# PRD')
    await writeFile(join(root, 'catatan.txt'), 'x')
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
    ok(await s.write('lepas.md', 'tidak merujuk', null))
  })
  it('move folder menulis ulang referensi di file lain (md & canvas) dan melaporkannya', async () => {
    expect((await s.move('flows', 'alur')).rewritten.sort()).toEqual(['other.canvas.json', 'prd.md'])
    expect((await s.read('prd.md')).content).toContain('doc: alur/login.canvas.json')
    expect((await s.read('other.canvas.json')).content).toContain('#/f/alur/login.canvas.json?node=a')
    expect((await s.read('lepas.md')).content).toBe('tidak merujuk')
    // penulisan ulang juga dicadangkan
    expect(await readdir(join(root, '.history/prd.md'))).toHaveLength(1)
  })
  it('move file tunggal ikut menulis ulang referensi', async () => {
    expect((await s.move('flows/login.canvas.json', 'masuk.canvas.json')).rewritten.sort()).toEqual(['other.canvas.json', 'prd.md'])
  })
  it('move ke tujuan yang sudah ada → ditolak', async () => {
    await expect(s.move('prd.md', 'lepas.md')).rejects.toBeInstanceOf(ExistsError)
  })
  it('move folder ke dalam dirinya sendiri → ditolak', async () => {
    await expect(s.move('flows', 'flows/sub')).rejects.toBeInstanceOf(PathError)
  })
  it('remove file & folder; yang tidak ada → NotFound', async () => {
    await s.remove('flows')
    await expect(s.read('flows/login.canvas.json')).rejects.toBeInstanceOf(NotFound)
    await expect(s.remove('flows')).rejects.toBeInstanceOf(NotFound)
  })
  it('mkdir membuat folder kosong yang tampil di tree', async () => {
    await s.mkdir('baru/dalam')
    expect((await s.tree()).filter((e) => e.kind === 'folder').map((e) => e.path)).toEqual(['baru', 'baru/dalam', 'flows'])
  })
})

describe('assets', () => {
  it('putAsset lalu readAsset mengembalikan byte yang sama', async () => {
    const data = Buffer.from([1, 2, 3, 255])
    await s.putAsset('img_a1.png', data)
    expect(Buffer.compare(await s.readAsset('img_a1.png'), data)).toBe(0)
  })
  it('nama aset tidak valid → PathError', async () => {
    for (const n of ['../x.png', 'a.exe', 'a/b.png', '.png']) await expect(s.putAsset(n, Buffer.from('x')), n).rejects.toBeInstanceOf(PathError)
  })
})
