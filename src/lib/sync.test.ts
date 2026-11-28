import { describe, expect, it } from 'vitest'
import { conflictMessage, decideOnExternalChange, EditTracker, externalVersion } from './sync'

describe('decideOnExternalChange', () => {
  it('versi sama dengan base → ignore', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'a')).toBe('ignore'))
  it('tanpa edit lokal → reload', () => expect(decideOnExternalChange({ dirty: false, baseVersion: 'a' }, 'b')).toBe('reload'))
  it('ada edit lokal → reload-discard (disk menang)', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'b')).toBe('reload-discard'))
  it('file dihapus dari luar (null) saat ada edit → reload-discard', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, null)).toBe('reload-discard'))
  it('file dihapus dari luar tanpa edit → reload', () => expect(decideOnExternalChange({ dirty: false, baseVersion: 'a' }, null)).toBe('reload'))
})

it('pesan konflik', () => {
  expect(conflictMessage('canvas')).toBe('File diubah dari luar. Edit terakhir Anda tidak tersimpan dan sudah disalin ke clipboard.')
  expect(conflictMessage('doc')).toBe(conflictMessage('canvas'))
})

describe('externalVersion (temuan review I4)', () => {
  const tree = [{ path: 'prd.md', kind: 'doc' as const, name: 'prd', mtime: 0, version: 'v9' }]
  it('changed/added → versi event; removed → null; file lain → undefined', () => {
    expect(externalVersion({ type: 'changed', path: 'prd.md', version: 'v2' }, 'prd.md', tree)).toBe('v2')
    expect(externalVersion({ type: 'removed', path: 'prd.md' }, 'prd.md', tree)).toBeNull()
    expect(externalVersion({ type: 'changed', path: 'lain.md', version: 'v2' }, 'prd.md', tree)).toBeUndefined()
  })
  it('renamed yang menulis ulang file ini → versi dari pohon terbaru', () => {
    expect(externalVersion({ type: 'renamed', from: 'flows', to: 'alur', rewritten: ['prd.md'] }, 'prd.md', tree)).toBe('v9')
    expect(externalVersion({ type: 'renamed', from: 'flows', to: 'alur', rewritten: [] }, 'prd.md', tree)).toBeUndefined()
  })
})

describe('EditTracker (temuan review I2)', () => {
  it('ketikan selama penyimpanan berjalan tetap dianggap belum tersimpan', () => {
    const t = new EditTracker()
    t.edit()
    const sent = t.beginSave()
    t.edit()
    t.saved(sent)
    expect(t.dirty).toBe(true)
    t.saved(t.beginSave())
    expect(t.dirty).toBe(false)
  })
  it('tanpa edit → tidak dirty; reset menghapus status', () => {
    const t = new EditTracker()
    expect(t.dirty).toBe(false)
    t.edit(); t.reset()
    expect(t.dirty).toBe(false)
  })
})
