import { describe, expect, it } from 'vitest'
import { embedHtml, markdownToHtml } from './docHtml'

describe('markdownToHtml', () => {
  it('kosong tetap kosong', () => {
    expect(markdownToHtml('  \n')).toBe('')
  })

  it('format dasar jadi HTML', () => {
    const html = markdownToHtml('# Judul\n\nTeks **tebal** dan *miring*.')
    expect(html).toContain('<h1>Judul</h1>')
    expect(html).toContain('<strong>tebal</strong>')
    expect(html).toContain('<em>miring</em>')
  })

  it('blok embed jadi node embed kanvas', () => {
    const html = markdownToHtml('Awal\n\n```embed\ndoc: doc_1\nnode: n_2\n```\n\nAkhir')
    expect(html).toContain(embedHtml({ doc: 'doc_1', node: 'n_2' }))
    expect(html).not.toContain('<pre>')
  })

  it('blok kode biasa tetap blok kode', () => {
    expect(markdownToHtml('```js\nlet a = 1\n```')).toContain('<pre><code class="language-js">')
  })

  it('task list jadi taskList dengan status centang', () => {
    const html = markdownToHtml('- [x] selesai\n- [ ] belum')
    expect(html).toContain('<ul data-type="taskList">')
    expect(html).toContain('<li data-type="taskItem" data-checked="true">selesai')
    expect(html).toContain('<li data-type="taskItem" data-checked="false">belum')
    expect(html).not.toContain('<input')
  })

  it('daftar biasa tidak berubah jadi taskList', () => {
    expect(markdownToHtml('- satu\n- dua')).toContain('<ul>\n<li>satu</li>')
  })

  it('atribut embed di-escape', () => {
    expect(embedHtml({ doc: 'a"b' })).toBe('<div data-canvas-embed="" data-doc="a&quot;b"></div>')
  })
})
