import { describe, expect, it } from 'vitest'
import { childrenOf, latestFile, parentOf, renamedPath, uniqueChildPath, validName } from './pathTree'
import type { TreeEntry } from '../../shared/fileApi'

const e = (path: string, kind: TreeEntry['kind'], mtime = 0): TreeEntry => ({ path, kind, name: path.split('/').pop()!.replace(/\.(canvas\.json|md)$/, ''), mtime })
const TREE = [e('flows', 'folder'), e('flows/a.canvas.json', 'canvas', 5), e('flows/Editor baru.canvas.json', 'canvas', 1), e('prd.md', 'doc', 9)]

describe('pathTree', () => {
  it('parentOf', () => {
    expect(parentOf('flows/a.canvas.json')).toBe('flows')
    expect(parentOf('prd.md')).toBe('')
  })
  it('childrenOf mempertahankan urutan pohon', () => {
    expect(childrenOf(TREE, '').map((x) => x.path)).toEqual(['flows', 'prd.md'])
    expect(childrenOf(TREE, 'flows').map((x) => x.path)).toEqual(['flows/a.canvas.json', 'flows/Editor baru.canvas.json'])
  })
  it('uniqueChildPath menambah nomor bila nama sudah ada', () => {
    expect(uniqueChildPath(TREE, 'flows', 'Editor baru', 'canvas')).toBe('flows/Editor baru 2.canvas.json')
    expect(uniqueChildPath(TREE, '', 'Doc baru', 'doc')).toBe('Doc baru.md')
    expect(uniqueChildPath(TREE, '', 'flows', 'folder')).toBe('flows 2')
  })
  it('renamedPath mempertahankan folder & ekstensi', () => {
    expect(renamedPath('flows/a.canvas.json', 'Masuk')).toBe('flows/Masuk.canvas.json')
    expect(renamedPath('prd.md', 'PRD auth')).toBe('PRD auth.md')
    expect(renamedPath('flows', 'alur')).toBe('alur')
  })
  it('validName menolak nama kosong, ber-/ , atau berawalan titik', () => {
    expect(validName('  Login ')).toBe('Login')
    for (const bad of ['', '  ', 'a/b', '.rahasia', 'a\\b']) expect(validName(bad)).toBeNull()
  })
  it('latestFile = file dengan mtime terbaru', () => {
    expect(latestFile(TREE)).toBe('prd.md')
    expect(latestFile([e('x', 'folder')])).toBeNull()
  })
})
