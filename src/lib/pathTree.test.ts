import { describe, expect, it } from 'vitest'
import { childrenOf, latestFile, parentOf, renamedPath, uniqueChildPath, validName } from './pathTree'
import type { TreeEntry } from '../../shared/fileApi'

const e = (path: string, kind: TreeEntry['kind'], mtime = 0): TreeEntry => ({ path, kind, name: path.split('/').pop()!.replace(/\.(canvas\.json|md)$/, ''), mtime })
const TREE = [e('flows', 'folder'), e('flows/a.canvas.json', 'canvas', 5), e('flows/New editor.canvas.json', 'canvas', 1), e('prd.md', 'doc', 9)]

describe('pathTree', () => {
  it('parentOf', () => {
    expect(parentOf('flows/a.canvas.json')).toBe('flows')
    expect(parentOf('prd.md')).toBe('')
  })
  it('childrenOf preserves tree order', () => {
    expect(childrenOf(TREE, '').map((x) => x.path)).toEqual(['flows', 'prd.md'])
    expect(childrenOf(TREE, 'flows').map((x) => x.path)).toEqual(['flows/a.canvas.json', 'flows/New editor.canvas.json'])
  })
  it('uniqueChildPath appends a number when the name already exists', () => {
    expect(uniqueChildPath(TREE, 'flows', 'New editor', 'canvas')).toBe('flows/New editor 2.canvas.json')
    expect(uniqueChildPath(TREE, '', 'New doc', 'doc')).toBe('New doc.md')
    expect(uniqueChildPath(TREE, '', 'flows', 'folder')).toBe('flows 2')
  })
  it('renamedPath preserves folder & extension', () => {
    expect(renamedPath('flows/a.canvas.json', 'Sign in')).toBe('flows/Sign in.canvas.json')
    expect(renamedPath('prd.md', 'PRD auth')).toBe('PRD auth.md')
    expect(renamedPath('flows', 'diagrams')).toBe('diagrams')
  })
  it('validName rejects empty names, names with /, or names starting with a dot', () => {
    expect(validName('  Login ')).toBe('Login')
    for (const bad of ['', '  ', 'a/b', '.secret', 'a\\b']) expect(validName(bad)).toBeNull()
  })
  it('latestFile = file with the newest mtime', () => {
    expect(latestFile(TREE)).toBe('prd.md')
    expect(latestFile([e('x', 'folder')])).toBeNull()
  })
})
