import { describe, expect, it } from 'vitest'
import type { AppNode } from '../types'
import { stripLegacyAi } from './legacy'

const comment = (id: string, thread: object[]) =>
  ({ id, type: 'comment', position: { x: 0, y: 0 }, data: { resolved: false, thread } }) as unknown as AppNode
const image = (id: string, data: object) =>
  ({ id, type: 'image', position: { x: 0, y: 0 }, data: { imageId: 'img', name: 'a.png', radius: 12, ...data } }) as unknown as AppNode

describe('stripLegacyAi', () => {
  it('membuang pesan AI dan field author; komentar yang seluruhnya dari AI dihapus', () => {
    const mixed = comment('c1', [{ id: 'm1', author: 'ai', text: 'saran', at: 1 }, { id: 'm2', author: 'user', text: 'oke', at: 2 }])
    const aiOnly = comment('c2', [{ id: 'm3', author: 'ai', text: 'cek', at: 1 }])
    const out = stripLegacyAi([mixed, aiOnly])
    expect(out.map((n) => n.id)).toEqual(['c1'])
    expect((out[0].data as { thread: unknown[] }).thread).toEqual([{ id: 'm2', text: 'oke', at: 2 }])
  })
  it('komentar kosong buatan user tetap ada', () => {
    const empty = comment('c', [])
    expect(stripLegacyAi([empty])).toEqual([empty])
  })
  it('menghapus area fokus gambar', () => {
    const out = stripLegacyAi([image('i', { focus: { x: 0, y: 0, w: 0.5, h: 0.5 } })])
    expect(out[0].data).not.toHaveProperty('focus')
  })
  it('dokumen bersih → array yang sama', () => {
    const nodes = [comment('c', [{ id: 'm', text: 'hai', at: 1 }]), image('i', {})]
    expect(stripLegacyAi(nodes)).toBe(nodes)
  })
})
