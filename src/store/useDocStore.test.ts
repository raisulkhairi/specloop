import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<string, string>()
const version = (s: string) => `v${s.length}_${[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`
const writes: { path: string; content: string; baseVersion: string | null }[] = []

vi.mock('../lib/api', () => ({
  readFile: vi.fn(async (path: string) => {
    const content = files.get(path)
    if (content === undefined) throw Object.assign(new Error('not found'), { status: 404 })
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

const { useDocStore, showCanvas } = await import('./useDocStore')
const { useConflict, keepMine } = await import('./useConflict')
const MIN = JSON.stringify({ nodes: [
  { id: 'a', type: 'shape', data: { shape: 'process', label: 'A' } },
  { id: 'c', type: 'comment', position: { x: 9000, y: 0 }, data: { target: 'a', text: 'far' } },
], edges: [] })

beforeEach(() => {
  files.clear(); writes.length = 0; clipboard.length = 0
  useConflict.setState({ current: null })
  useDocStore.setState({ currentId: null, nodes: [], edges: [], status: 'idle' })
})

const st = () => useDocStore.getState()

describe('openDoc / saveCurrent', () => {
  it('openDoc a minimal file then saveCurrent without edits → writeFile is not called', async () => {
    files.set('flows/a.canvas.json', MIN)
    await st().openDoc('flows/a.canvas.json')
    expect(st().status).toBe('ready')
    expect(st().needsLayout).toEqual(['a'])
    await st().saveCurrent()
    expect(writes).toEqual([])
  })
  it('edit → saveCurrent writes with the baseVersion from disk', async () => {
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
  it('invalid status → saveCurrent never writes', async () => {
    files.set('broken.canvas.json', '{\n oops')
    await st().openDoc('broken.canvas.json')
    expect(st().status).toBe('invalid')
    expect(st().invalid).toMatchObject({ line: 2 })
    useDocStore.setState({ nodes: [] })
    await st().saveCurrent()
    expect(writes).toEqual([])
  })
  it('file does not exist → status missing', async () => {
    await st().openDoc('gone.canvas.json')
    expect(st().status).toBe('missing')
  })
  it('409 → clipboard holds the local text, state = disk contents, no second PUT', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'local' })
    // Claude writes the file between the edit and the autosave
    files.set('a.canvas.json', MIN.replace('"A"', '"from claude"'))
    await st().saveCurrent()
    expect(writes).toHaveLength(1)
    expect(clipboard).toHaveLength(1)
    expect(clipboard[0]).toContain('local')
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('from claude')
    await st().saveCurrent()
    expect(writes).toHaveLength(1)
  })
})

describe('server unreachable', () => {
  it('saveCurrent does not throw, edits stay unsaved, then get saved when the server is back', async () => {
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
  it('closing a canvas whose save fails keeps the edits in the conflict banner; "use my edits" writes them later', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'offline' })
    const api = await import('../lib/api')
    vi.mocked(api.writeFile).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await st().closeDoc()
    expect(st().currentId).toBeNull()
    const c = useConflict.getState().current
    expect(c).toMatchObject({ path: 'a.canvas.json', kind: 'canvas', reason: 'unsaved' })
    expect(JSON.parse(c!.mine).nodes[0].data.label).toBe('offline')
    expect(await keepMine()).toBe(true)
    expect(JSON.parse(files.get('a.canvas.json')!).nodes[0].data.label).toBe('offline')
  })
})

describe('showCanvas (switching files quickly)', () => {
  beforeEach(async () => {
    for (const p of ['a', 'b', 'c']) files.set(`${p}.canvas.json`, MIN)
    await showCanvas('a.canvas.json')
  })
  it('A → B → a Doc (null): ends with no canvas open', async () => {
    void showCanvas('b.canvas.json')
    await showCanvas(null)
    expect(st().currentId).toBeNull()
    expect(st().status).toBe('idle')
  })
  it('A → B → A: A stays open and ready (editor not left empty)', async () => {
    void showCanvas('b.canvas.json')
    await showCanvas('a.canvas.json')
    expect(st().currentId).toBe('a.canvas.json')
    expect(st().status).toBe('ready')
  })
  it('A → B → C: ends on C; B is never opened', async () => {
    const api = await import('../lib/api')
    vi.mocked(api.readFile).mockClear()
    void showCanvas('b.canvas.json')
    await showCanvas('c.canvas.json')
    expect(st().currentId).toBe('c.canvas.json')
    expect(st().status).toBe('ready')
    expect(vi.mocked(api.readFile).mock.calls.map((c) => c[0])).toEqual(['c.canvas.json'])
  })
  it('a switch that starts while a canvas is still opening ends on the latest one', async () => {
    const opening = showCanvas('b.canvas.json')
    await Promise.resolve()
    void showCanvas(null)
    await opening
    await showCanvas(null)
    expect(st().currentId).toBeNull()
  })
})

describe('save conflict', () => {
  it('409 on a save: edits made while the PUT was in flight are kept in the conflict banner too', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'first' })
    const api = await import('../lib/api')
    let release!: () => void
    vi.mocked(api.writeFile).mockImplementationOnce(async () => {
      await new Promise<void>((ok) => { release = ok })
      return { ok: false, content: MIN.replace('"A"', '"disk"'), version: 'other' }
    })
    const saving = st().saveCurrent()
    await Promise.resolve(); await Promise.resolve()
    st().updateNodeData('a', { label: 'typed during save' })
    release()
    await saving
    const mine = JSON.parse(useConflict.getState().current!.mine)
    expect(mine.nodes[0].data.label).toBe('typed during save')
  })
})

describe('applyExternal', () => {
  it('no local edits → reload, selection kept, undo reset', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().snapshot()
    useDocStore.setState({ nodes: st().nodes.map((n) => (n.id === 'a' ? { ...n, selected: true } : n)) })
    files.set('a.canvas.json', MIN.replace('"A"', '"new"'))
    await st().applyExternal(version(files.get('a.canvas.json')!))
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('new')
    expect(a.selected).toBe(true)
    expect(st().past).toEqual([])
    expect(clipboard).toEqual([])
  })
  it('an event for the old file arriving while another file opens does not load the old file (review finding I5)', async () => {
    files.set('a.canvas.json', MIN)
    files.set('b.canvas.json', MIN.replace('"A"', '"B contents"'))
    await st().openDoc('a.canvas.json')
    files.set('a.canvas.json', MIN.replace('"A"', '"new A"'))
    const ext = st().applyExternal(version(files.get('a.canvas.json')!))
    const open = st().openDoc('b.canvas.json')
    await Promise.all([ext, open])
    expect(st().currentId).toBe('b.canvas.json')
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('B contents')
    expect(st().baseVersion).toBe(version(files.get('b.canvas.json')!))
  })
  it('version equal to base → ignored', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    const before = st().nodes
    await st().applyExternal(version(MIN))
    expect(st().nodes).toBe(before)
  })
  it('local edits present → disk wins + clipboard', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'local' })
    files.set('a.canvas.json', MIN.replace('"A"', '"claude"'))
    await st().applyExternal(version(files.get('a.canvas.json')!))
    const a = st().nodes.find((n) => n.id === 'a')!
    expect(a.type === 'shape' && a.data.label).toBe('claude')
    expect(clipboard[0]).toContain('local')
    expect(useConflict.getState().current).toEqual({ path: 'a.canvas.json', kind: 'canvas', mine: expect.stringContaining('local') })
  })
  it('keepMine → local edits overwrite the disk version and are reloaded into the editor', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    st().updateNodeData('a', { label: 'local' })
    files.set('a.canvas.json', MIN.replace('"A"', '"claude"'))
    await st().applyExternal(version(files.get('a.canvas.json')!))
    expect(await keepMine()).toBe(true)
    expect(files.get('a.canvas.json')).toContain('local')
    expect(useConflict.getState().current).toBeNull()
    await vi.waitFor(() => { const a = st().nodes.find((n) => n.id === 'a')!; expect(a.type === 'shape' && a.data.label).toBe('local') })
  })
  it('file broken externally → status invalid, then recovers when fixed', async () => {
    files.set('a.canvas.json', MIN)
    await st().openDoc('a.canvas.json')
    files.set('a.canvas.json', '{ broken')
    await st().applyExternal(version('{ broken'))
    expect(st().status).toBe('invalid')
    files.set('a.canvas.json', MIN)
    await st().applyExternal(version(MIN))
    expect(st().status).toBe('ready')
  })
})
