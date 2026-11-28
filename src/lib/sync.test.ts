import { describe, expect, it } from 'vitest'
import { conflictMessage, decideOnExternalChange } from './sync'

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
