import { describe, expect, it } from 'vitest'
import { lineDiff, openComments } from './feedback'
import { makeNode } from './nodeFactory'

const shape = (id: string, label: string) => makeNode({ kind: 'shape', shape: 'process', label }, { x: 0, y: 0 }, id)
const comment = (id: string, target: string | undefined, text: string, resolved = false) => {
  const c = makeNode({ kind: 'comment', target, text }, { x: 0, y: 0 }, id)
  return c.type === 'comment' ? { ...c, data: { ...c.data, resolved } } : c
}

describe('openComments', () => {
  it('hanya komentar yang belum selesai, dengan label elemen yang dikomentari', () => {
    const nodes = [shape('valid', 'Validasi email'), comment('c1', 'valid', 'Tambah cek domain'), comment('c2', undefined, 'Umum'), comment('c3', 'valid', 'Sudah', true)]
    expect(openComments(nodes)).toEqual([
      { id: 'c1', target: 'valid', targetLabel: 'Validasi email', thread: [expect.objectContaining({ text: 'Tambah cek domain' })] },
      { id: 'c2', thread: [expect.objectContaining({ text: 'Umum' })] },
    ])
  })
  it('target yang sudah tidak ada → tanpa label', () => {
    expect(openComments([comment('c1', 'hilang', 'x')])[0]).toEqual(expect.objectContaining({ target: 'hilang', targetLabel: undefined }))
  })
})

describe('lineDiff', () => {
  it('isi sama → string kosong', () => { expect(lineDiff('a\nb\n', 'a\nb\n')).toBe('') })
  it('baris yang diubah ditandai -/+ dengan konteks dan nomor baris', () => {
    const a = ['1', '2', '3', '4', '5', '6', '7', '8'].join('\n')
    const b = ['1', '2', '3', 'EMPAT', '5', '6', '7', '8'].join('\n')
    expect(lineDiff(a, b)).toBe(['@@ baris 2 @@', '  2', '  3', '- 4', '+ EMPAT', '  5', '  6'].join('\n'))
  })
  it('file baru → semua baris +', () => { expect(lineDiff('', 'x\ny')).toBe(['@@ baris 1 @@', '+ x', '+ y'].join('\n')) })
})
