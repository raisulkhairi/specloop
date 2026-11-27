import { describe, expect, it } from 'vitest'
import { elementLink, findElementLinks, replaceElementLinks, splitHash } from './elementLink'
import { encodeMentions } from './mentions'

const BASE = 'http://localhost:5173/'
const link = (node: string, doc = 'doc_1') => elementLink(BASE, { project: 'prj_a', doc, node })

describe('elementLink', () => {
  it('membuat URL yang membuka file & elemen', () => {
    expect(link('n_login')).toBe('http://localhost:5173/#/p/prj_a/doc_1?node=n_login')
  })
  it('bolak-balik: link → ref', () => {
    expect(findElementLinks(`cek ${link('n_x')} ya`)).toEqual([{ project: 'prj_a', doc: 'doc_1', node: 'n_x', start: 4, end: 4 + link('n_x').length }])
    expect(findElementLinks('https://example.com/#/p/a')).toEqual([])
  })
  it('router memisahkan ?node= dari path', () => {
    expect(splitHash('#/p/prj_a/doc_1?node=n_x')).toEqual({ path: '#/p/prj_a/doc_1', node: 'n_x' })
    expect(splitHash('#/p/prj_a/doc_1')).toEqual({ path: '#/p/prj_a/doc_1', node: null })
  })
})

describe('replaceElementLinks (tempel di chat)', () => {
  const labels: Record<string, string> = { n_login: 'Validasi login', n_dash: 'Dashboard' }
  const labelOf = (id: string) => labels[id] ?? null
  it('link file ini → @Label, beberapa sekaligus, teks lain tetap', () => {
    const r = replaceElementLinks(`ubah ${link('n_login')} dan ${link('n_dash')} jadi merah`, 'doc_1', labelOf)
    expect(r.text).toBe('ubah @Validasi login dan @Dashboard jadi merah')
    expect(r.refs).toEqual([{ id: 'n_login', label: 'Validasi login' }, { id: 'n_dash', label: 'Dashboard' }])
    expect(r.foreign).toBe(0)
  })
  it('link file lain / elemen terhapus dibiarkan apa adanya', () => {
    const other = link('n_login', 'doc_2'), gone = link('n_gone')
    const r = replaceElementLinks(`${other} ${gone}`, 'doc_1', labelOf)
    expect(r.text).toBe(`${other} ${gone}`)
    expect(r.refs).toEqual([])
    expect(r.foreign).toBe(1)
  })
  it('hasilnya dikodekan ke token pasti', () => {
    const r = replaceElementLinks(`cek ${link('n_login')}`, 'doc_1', labelOf)
    expect(encodeMentions(r.text, r.refs)).toBe('cek @[Validasi login](n_login)')
  })
})
