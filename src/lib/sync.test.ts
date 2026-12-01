import { describe, expect, it } from 'vitest'
import { decideOnExternalChange, diffTrees, EditTracker, externalVersion } from './sync'

describe('decideOnExternalChange', () => {
  it('version equals base → ignore', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'a')).toBe('ignore'))
  it('no local edits → reload', () => expect(decideOnExternalChange({ dirty: false, baseVersion: 'a' }, 'b')).toBe('reload'))
  it('local edits → reload-discard (disk wins)', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'b')).toBe('reload-discard'))
  it('file deleted externally (null) while edited → reload-discard', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, null)).toBe('reload-discard'))
  it('file deleted externally without edits → reload', () => expect(decideOnExternalChange({ dirty: false, baseVersion: 'a' }, null)).toBe('reload'))
})

describe('externalVersion (review finding I4)', () => {
  const tree = [{ path: 'prd.md', kind: 'doc' as const, name: 'prd', mtime: 0, version: 'v9' }]
  it('changed/added → event version; removed → null; other file → undefined', () => {
    expect(externalVersion({ type: 'changed', path: 'prd.md', version: 'v2' }, 'prd.md', tree)).toBe('v2')
    expect(externalVersion({ type: 'removed', path: 'prd.md' }, 'prd.md', tree)).toBeNull()
    expect(externalVersion({ type: 'changed', path: 'other.md', version: 'v2' }, 'prd.md', tree)).toBeUndefined()
  })
  it('renamed that rewrote this file → version from the latest tree', () => {
    expect(externalVersion({ type: 'renamed', from: 'flows', to: 'process', rewritten: ['prd.md'] }, 'prd.md', tree)).toBe('v9')
    expect(externalVersion({ type: 'renamed', from: 'flows', to: 'process', rewritten: [] }, 'prd.md', tree)).toBeUndefined()
  })
})

describe('EditTracker (review finding I2)', () => {
  it('typing while a save is in flight still counts as unsaved', () => {
    const t = new EditTracker()
    t.edit()
    const sent = t.beginSave()
    t.edit()
    t.saved(sent)
    expect(t.dirty).toBe(true)
    t.saved(t.beginSave())
    expect(t.dirty).toBe(false)
  })
  it('no edits → not dirty; reset clears the state', () => {
    const t = new EditTracker()
    expect(t.dirty).toBe(false)
    t.edit(); t.reset()
    expect(t.dirty).toBe(false)
  })
})

describe('diffTrees (SSE reconnected)', () => {
  const f = (path: string, version: string) => ({ path, kind: 'doc' as const, name: path, mtime: 0, version })
  it('files changed, added, and removed while disconnected become events', () => {
    const prev = [f('a.md', '1'), f('b.md', '1'), f('c.md', '1'), { path: 'dir', kind: 'folder' as const, name: 'dir', mtime: 0 }]
    const next = [f('a.md', '1'), f('b.md', '2'), f('d.md', '1')]
    expect(diffTrees(prev, next)).toEqual([
      { type: 'changed', path: 'b.md', version: '2' },
      { type: 'added', path: 'd.md', version: '1' },
      { type: 'removed', path: 'c.md' },
    ])
  })
})
