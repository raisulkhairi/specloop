import { describe, expect, it } from 'vitest'
import { elementLink, findElementLinks, relativizeElementLinks, replaceElementLinks, splitHash } from './elementLink'
import { encodeMentions } from './mentions'

const BASE = 'http://localhost:5173/'
const link = (node: string, doc = 'flows/doc 1.canvas.json') => elementLink(BASE, { doc, node })
const DOC = 'flows/doc 1.canvas.json'

describe('elementLink', () => {
  it('membuat URL yang membuka file & elemen', () => {
    expect(link('n_login')).toBe('http://localhost:5173/#/f/flows/doc%201.canvas.json?node=n_login')
  })
  it('bolak-balik: link → ref', () => {
    expect(findElementLinks(`cek ${link('n_x')} ya`)).toEqual([{ doc: DOC, node: 'n_x', start: 4, end: 4 + link('n_x').length }])
    expect(findElementLinks('https://example.com/#/p/a')).toEqual([])
  })
  it('link relatif tanpa origin juga dikenali', () => {
    expect(findElementLinks('[a](#/f/a.canvas.json?node=k)')).toEqual([{ doc: 'a.canvas.json', node: 'k', start: 4, end: 4 + '#/f/a.canvas.json?node=k'.length }])
  })
  it('format lama #/p/<project>/<file> dikenali sebagai file lain', () => {
    const old = 'http://localhost:5173/#/p/prj_a/doc_1?node=n_x'
    expect(findElementLinks(`a ${old}`)).toEqual([{ doc: 'doc_1', node: 'n_x', start: 2, end: 2 + old.length }])
    expect(replaceElementLinks(old, DOC, () => 'X').foreign).toBe(1)
  })
  it('relativize hanya untuk origin lokal', () => {
    expect(relativizeElementLinks('http://127.0.0.1:8788/#/f/a.md')).toBe('#/f/a.md')
    expect(relativizeElementLinks('http://localhost:5173/#/f/a.canvas.json?node=x')).toBe('#/f/a.canvas.json?node=x')
    expect(relativizeElementLinks('https://example.com/#/f/a.md')).toBe('https://example.com/#/f/a.md')
    expect(relativizeElementLinks('http://localhost:5173/docs')).toBe('http://localhost:5173/docs')
  })
  it('router memisahkan ?node= dari path', () => {
    expect(splitHash('#/f/a/b.md?node=n_x')).toEqual({ path: '#/f/a/b.md', node: 'n_x' })
    expect(splitHash('#/f/a/b.md')).toEqual({ path: '#/f/a/b.md', node: null })
  })
})

describe('replaceElementLinks (tempel di chat)', () => {
  const labels: Record<string, string> = { n_login: 'Validasi login', n_dash: 'Dashboard' }
  const labelOf = (id: string) => labels[id] ?? null
  it('link file ini → @Label, beberapa sekaligus, teks lain tetap', () => {
    const r = replaceElementLinks(`ubah ${link('n_login')} dan ${link('n_dash')} jadi merah`, DOC, labelOf)
    expect(r.text).toBe('ubah @Validasi login dan @Dashboard jadi merah')
    expect(r.refs).toEqual([{ id: 'n_login', label: 'Validasi login' }, { id: 'n_dash', label: 'Dashboard' }])
    expect(r.foreign).toBe(0)
  })
  it('link file lain / elemen terhapus dibiarkan apa adanya', () => {
    const other = link('n_login', 'lain.canvas.json'), gone = link('n_gone')
    const r = replaceElementLinks(`${other} ${gone}`, DOC, labelOf)
    expect(r.text).toBe(`${other} ${gone}`)
    expect(r.refs).toEqual([])
    expect(r.foreign).toBe(1)
  })
  it('hasilnya dikodekan ke token pasti', () => {
    const r = replaceElementLinks(`cek ${link('n_login')}`, DOC, labelOf)
    expect(encodeMentions(r.text, r.refs)).toBe('cek @[Validasi login](n_login)')
  })
})
