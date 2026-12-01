import { describe, expect, it } from 'vitest'
import { elementLink, findElementLinks, relativizeElementLinks, replaceElementLinks, splitHash } from './elementLink'
import { encodeMentions } from './mentions'

const BASE = 'http://localhost:5173/'
const link = (node: string, doc = 'flows/doc 1.canvas.json') => elementLink(BASE, { doc, node })
const DOC = 'flows/doc 1.canvas.json'

describe('elementLink', () => {
  it('builds a URL that opens the file & element', () => {
    expect(link('n_login')).toBe('http://localhost:5173/#/f/flows/doc%201.canvas.json?node=n_login')
  })
  it('round-trip: link → ref', () => {
    expect(findElementLinks(`see ${link('n_x')} ok`)).toEqual([{ doc: DOC, node: 'n_x', start: 4, end: 4 + link('n_x').length }])
    expect(findElementLinks('https://example.com/#/p/a')).toEqual([])
  })
  it('relative links without an origin are recognized too', () => {
    expect(findElementLinks('[a](#/f/a.canvas.json?node=k)')).toEqual([{ doc: 'a.canvas.json', node: 'k', start: 4, end: 4 + '#/f/a.canvas.json?node=k'.length }])
  })
  it('the old #/p/<project>/<file> format is recognized as another file', () => {
    const old = 'http://localhost:5173/#/p/prj_a/doc_1?node=n_x'
    expect(findElementLinks(`a ${old}`)).toEqual([{ doc: 'doc_1', node: 'n_x', start: 2, end: 2 + old.length }])
    expect(replaceElementLinks(old, DOC, () => 'X').foreign).toBe(1)
  })
  it('relativize only applies to local origins', () => {
    expect(relativizeElementLinks('http://127.0.0.1:8788/#/f/a.md')).toBe('#/f/a.md')
    expect(relativizeElementLinks('http://localhost:5173/#/f/a.canvas.json?node=x')).toBe('#/f/a.canvas.json?node=x')
    expect(relativizeElementLinks('https://example.com/#/f/a.md')).toBe('https://example.com/#/f/a.md')
    expect(relativizeElementLinks('http://localhost:5173/docs')).toBe('http://localhost:5173/docs')
  })
  it('router splits ?node= from the path', () => {
    expect(splitHash('#/f/a/b.md?node=n_x')).toEqual({ path: '#/f/a/b.md', node: 'n_x' })
    expect(splitHash('#/f/a/b.md')).toEqual({ path: '#/f/a/b.md', node: null })
  })
})

describe('replaceElementLinks (paste in chat)', () => {
  const labels: Record<string, string> = { n_login: 'Validate login', n_dash: 'Dashboard' }
  const labelOf = (id: string) => labels[id] ?? null
  it('links to this file → @Label, several at once, other text unchanged', () => {
    const r = replaceElementLinks(`make ${link('n_login')} and ${link('n_dash')} red`, DOC, labelOf)
    expect(r.text).toBe('make @Validate login and @Dashboard red')
    expect(r.refs).toEqual([{ id: 'n_login', label: 'Validate login' }, { id: 'n_dash', label: 'Dashboard' }])
    expect(r.foreign).toBe(0)
  })
  it('links to other files / deleted elements are left as is', () => {
    const other = link('n_login', 'other.canvas.json'), gone = link('n_gone')
    const r = replaceElementLinks(`${other} ${gone}`, DOC, labelOf)
    expect(r.text).toBe(`${other} ${gone}`)
    expect(r.refs).toEqual([])
    expect(r.foreign).toBe(1)
  })
  it('the result is encoded into exact tokens', () => {
    const r = replaceElementLinks(`see ${link('n_login')}`, DOC, labelOf)
    expect(encodeMentions(r.text, r.refs)).toBe('see @[Validate login](n_login)')
  })
})
