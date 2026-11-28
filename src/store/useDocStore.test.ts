import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<string, string>()
const version = (s: string) => `v${s.length}_${[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`
const writes: { path: string; content: string; baseVersion: string | null }[] = []

vi.mock('../lib/api', () => ({
  readFile: vi.fn(async (path: string) => {
    const content = files.get(path)
    if (content === undefined) throw Object.assign(new Error('tidak ada'), { status: 404 })
    return { content, version: version(content) }
  }),
  writeFile: vi.fn(async (path: string, content: string, baseVersion: string | null) => {
    writes.push({ path, content, baseVersion })
    const cur = files.get(path)
    const curV = cur === undefined ? null : version(cur)
    if (curV !== baseVersion) return { ok: false, content: cur ?? null, version: curV }
    files.set(path, content)
    return { ok: true, version: version(content) }
  }),
}))

const clipboard: string[] = []
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t: string) => { clipboard.push(t) } } }, configurable: true })

const { useDocStore } = await import('./useDocStore')
const { useConflict, keepMine } = await import('./useConflict')
const MIN = JSON.stringify({ nodes: [
  { id: 'a', type: 'shape', data: { shape: 'process', label: 'A' } },
  { id: 'c', type: 'comment', position: { x: 9000, y: 0 }, data: { target: 'a', text: 'jauh' } },
], edges: [] })

beforeEach(() => {
  files.clear(); writes.length = 0; clipboard.length = 0
  useConflict.setState({ current: null })
  useDocStore.setState({ currentId: null, nodes: [], edges: [], status: 'idle' })
})

const st = () => useDocStore.getState()

describe('openDoc / saveCurrent', () => {
  it('openDoc file minimal lalu saveCurrent tanpa edit → writeFile tidak dipanggil', async () => {
    files.set('flows/a.canvas.json', MIN)
    await st().openDoc('flows/a.canvas.json')
    expect(st().status).toBe('ready')
    expect(st().needsLayout).toEqual(['a'])
    await st().saveCurrent()
    expect(writes).toEqual([])
  })
  it('edit → saveCurrent menulis dengan baseVersion dari disk', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'B' })
    await st().saveCurrent()
    expect(writes).toHaveLength(1)
    expect(writes[0].baseVersion).toBe(version(MIN))
    expect(JSON.parse(files.get('a.canvas.json')!).nodes[0].data.label).toBe('B')
    await st().saveCurrent()
    expect(writes).toHaveLength(1)
  })
  it('status invalid → saveCurrent tidak pernah menulis', async () => {
    files.set('rusak.canvas.json', '{\n oops')
    await st().openDoc('rusak.canvas.json')
    expect(st().status).toBe('invalid')
    expect(st().invalid).toMatchObject({ line: 2 })
    useDocStore.setState({ nodes: [] })
    await st().saveCurrent()
    expect(writes).toEqual([])
  })
  it('file tidak ada → status missing', async () => {
    await st().openDoc('hilang.canvas.json')
    expect(st().status).toBe('missing')
  })
  it('409 → clipboard berisi teks lokal, state = isi disk, tidak ada PUT kedua', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'lokal' })
    // Claude menulis file di antara edit dan autosave
    files.set('a.canvas.json', MIN.replace('"A"', '"dari claude"'))
    await st().saveCurrent()
    expect(writes).toHaveLength(1)
    expect(clipboard).toHaveLength(1)
    expect(clipboard[0]).toContain('lokal')
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('dari claude')
    await st().saveCurrent()
    expect(writes).toHaveLength(1)
  })
})

describe('server tidak bisa dihubungi', () => {
  it('saveCurrent tidak melempar error, edit tetap dianggap belum tersimpan, lalu tersimpan saat server kembali', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'offline' })
    const api = await import('../lib/api')
    vi.mocked(api.writeFile).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(st().saveCurrent()).resolves.toBeUndefined()
    expect(st().isDirty()).toBe(true)
    await st().saveCurrent()
    expect(JSON.parse(files.get('a.canvas.json')!).nodes[0].data.label).toBe('offline')
  })
})

describe('applyExternal', () => {
  it('tanpa edit lokal → muat ulang, pilihan dipertahankan, undo di-reset', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().snapshot()
    useDocStore.setState({ nodes: st().nodes.map((n) => (n.id === 'a' ? { ...n, selected: true } : n)) })
    files.set('a.canvas.json', MIN.replace('"A"', '"baru"'))
    await st().applyExternal(version(files.get('a.canvas.json')!))
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('baru')
    expect(a.selected).toBe(true)
    expect(st().past).toEqual([])
    expect(clipboard).toEqual([])
  })
  it('event untuk file lama yang datang saat file lain dibuka tidak memuat file lama (temuan review I5)', async () => {
    files.set('a.canvas.json', MIN)
    files.set('b.canvas.json', MIN.replace('"A"', '"isi B"'))
    await st().openDoc('a.canvas.json')
    files.set('a.canvas.json', MIN.replace('"A"', '"A baru"'))
    const ext = st().applyExternal(version(files.get('a.canvas.json')!))
    const open = st().openDoc('b.canvas.json')
    await Promise.all([ext, open])
    expect(st().currentId).toBe('b.canvas.json')
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('isi B')
    expect(st().baseVersion).toBe(version(files.get('b.canvas.json')!))
  })
  it('versi sama dengan base → diabaikan', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    const before = st().nodes
    await st().applyExternal(version(MIN))
    expect(st().nodes).toBe(before)
  })
  it('ada edit lokal → disk menang + clipboard', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'lokal' })
    files.set('a.canvas.json', MIN.replace('"A"', '"claude"'))
    await st().applyExternal(version(files.get('a.canvas.json')!))
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('claude')
    expect(clipboard[0]).toContain('lokal')
    expect(useConflict.getState().current).toEqual({ path: 'a.canvas.json', kind: 'canvas', mine: expect.stringContaining('lokal') })
  })
  it('keepMine → edit lokal menimpa versi disk dan dimuat ulang ke editor', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'lokal' })
    files.set('a.canvas.json', MIN.replace('"A"', '"claude"'))
    await st().applyExternal(version(files.get('a.canvas.json')!))
    expect(await keepMine()).toBe(true)
    expect(files.get('a.canvas.json')).toContain('lokal')
    expect(useConflict.getState().current).toBeNull()
    await vi.waitFor(() => { const a = st().nodes.find((n) => n.id === 'a')!; expect(a.type === 'shape' && a.data.label).toBe('lokal') })
  })
  it('file rusak dari luar → status invalid, lalu pulih saat diperbaiki', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    files.set('a.canvas.json', '{ rusak')
    await st().applyExternal(version('{ rusak'))
    expect(st().status).toBe('invalid')
    files.set('a.canvas.json', MIN)
    await st().applyExternal(version(MIN))
    expect(st().status).toBe('ready')
  })
})
