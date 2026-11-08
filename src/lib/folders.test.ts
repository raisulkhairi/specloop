import { describe, expect, it } from 'vitest'
import type { Doc, Folder } from '../types'
import { adoptOrphans, canMoveFolder, descendantFolderIds, folderContents, folderPath, folderTree, itemCount, projectScope, projectStats } from './folders'

const f = (id: string, parentId: string | null, name = id, projectId = 'P'): Folder => ({ id, name, projectId, parentId, updatedAt: 0 })
const d = (id: string, folderId: string | null, updatedAt = 0, kind: Doc['kind'] = 'canvas'): Doc =>
  ({ id, name: id, nodes: [], edges: [], updatedAt, folderId, kind, projectId: 'P' })

// proyek/ ├ editor/  ├ docs/  └ editor-2/ (└ sub/)
const folders = { p: f('p', null, 'proyek'), a: f('a', 'p', 'editor'), b: f('b', 'p', 'docs'), c: f('c', 'p', 'editor-2'), s: f('s', 'c', 'sub') }
const docs = { d1: d('d1', 'a', 1), d2: d('d2', 'b', 2, 'text'), d3: d('d3', 'c', 3), d4: d('d4', null, 4), d5: d('d5', 'hilang', 5) }

describe('folders', () => {
  it('turunan folder rekursif', () => {
    expect([...descendantFolderIds(folders, 'p')].sort()).toEqual(['a', 'b', 'c', 'p', 's'])
    expect([...descendantFolderIds(folders, 'c')].sort()).toEqual(['c', 's'])
  })

  it('menolak memindah folder ke dirinya sendiri atau turunannya', () => {
    expect(canMoveFolder(folders, 'p', 's')).toBe(false)
    expect(canMoveFolder(folders, 'c', 'c')).toBe(false)
    expect(canMoveFolder(folders, 'c', 'a')).toBe(true)
    expect(canMoveFolder(folders, 's', null)).toBe(true)
  })

  it('breadcrumb dari root', () => {
    expect(folderPath(folders, 's').map((x) => x.id)).toEqual(['p', 'c', 's'])
    expect(folderPath(folders, null)).toEqual([])
  })

  it('isi folder: subfolder A–Z, file terbaru dulu; folder yang hilang dianggap root', () => {
    const p = folderContents(folders, docs, 'p')
    expect(p.folders.map((x) => x.name)).toEqual(['docs', 'editor', 'editor-2'])
    expect(folderContents(folders, docs, null).docs.map((x) => x.id)).toEqual(['d5', 'd4'])
    expect(itemCount(folders, docs, 'c')).toBe(2)
  })

  it('pohon rata dengan kedalaman', () => {
    expect(folderTree(folders).map((x) => `${x.depth}:${x.folder.id}`)).toEqual(['0:p', '1:b', '1:a', '1:c', '2:s'])
  })

  it('membatasi ke satu project', () => {
    const other = { ...folders, x: f('x', null, 'lain', 'Q') }
    const docs2 = { ...docs, q1: { ...d('q1', 'x'), projectId: 'Q' } }
    const sc = projectScope(other, docs2, 'Q')
    expect(Object.keys(sc.folders)).toEqual(['x'])
    expect(Object.keys(sc.docs)).toEqual(['q1'])
    const st = projectStats(folders, docs, 'P')
    expect([st.folderCount, st.fileCount, st.latest?.id, st.latestCanvas?.id]).toEqual([5, 5, 'd5', 'd5'])
  })

  it('migrasi: data tanpa project dikumpulkan ke satu project', () => {
    const legacyF = { a: { id: 'a', name: 'a', parentId: null, updatedAt: 0 } as unknown as Folder }
    const legacyD = { z: { id: 'z', name: 'z', nodes: [], edges: [], updatedAt: 9 } as Doc }
    const out = adoptOrphans({ docs: legacyD, folders: legacyF, projects: {} }, 'NEW')
    expect(out.projects.NEW).toEqual({ id: 'NEW', name: 'Project saya', updatedAt: 9 })
    expect(out.folders.a.projectId).toBe('NEW')
    expect(out.docs.z.projectId).toBe('NEW')
    const same = { docs: { z: { ...legacyD.z, projectId: 'NEW' } }, folders: {}, projects: out.projects }
    expect(adoptOrphans(same, 'OTHER')).toBe(same)
  })
})
