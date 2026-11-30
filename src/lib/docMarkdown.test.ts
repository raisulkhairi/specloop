import { describe, expect, it } from 'vitest'
import { detectUnsupported, docWriteText, embedHtml, htmlToMarkdown, markdownToHtml } from './docMarkdown'
import prdMd from '../../examples/.specsight/prd-auth.md?raw'
import designMd from '../../examples/.specsight/design-system.md?raw'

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
    const html = markdownToHtml('Awal\n\n```embed\ndoc: flows/a.canvas.json\nnode: n_2\n```\n\nAkhir')
    expect(html).toContain(embedHtml({ doc: 'flows/a.canvas.json', node: 'n_2' }))
    expect(html).not.toContain('<pre>')
  })
  it('blok kode biasa tetap blok kode', () => {
    expect(markdownToHtml('```js\nlet a = 1\n```')).toContain('<pre><code class="language-js">')
  })
  it('task list jadi taskList dengan status centang, tanpa input', () => {
    const html = markdownToHtml('- [x] selesai\n- [ ] belum')
    expect(html).toContain('<ul data-type="taskList">')
    expect(html).toContain('<li data-type="taskItem" data-checked="true">selesai')
    expect(html).not.toContain('<input')
  })
  it('atribut embed di-escape', () => {
    expect(embedHtml({ doc: 'a"b' })).toBe('<div data-canvas-embed="" data-doc="a&quot;b"></div>')
  })
  it('potongan HTML dibentuk ulang sesuai yang dibaca editor', () => {
    expect(markdownToHtml('<p align="center">**Tengah**</p>')).toContain('<p style="text-align:center"><strong>Tengah</strong></p>')
    expect(markdownToHtml('a <mark style="background:#fde68a">b</mark>')).toContain('<mark data-color="#fde68a" style="background-color:#fde68a">b</mark>')
    expect(markdownToHtml('a <span style="color:#ef4444">b</span>')).toContain('<span style="color:#ef4444">b</span>')
  })
})

const roundTrip = (md: string) => htmlToMarkdown(markdownToHtml(md))

describe('round-trip markdown → html → markdown', () => {
  it.each([
    ['# Judul\n\nParagraf dengan **tebal**, *miring*, ~~coret~~ dan `kode`.'],
    ['## Sub\n\n### Sub lagi'],
    ['- satu\n- dua\n  - anak'],
    ['1. a\n2. b'],
    ['- [ ] belum\n- [x] sudah'],
    ['| A | B |\n| --- | --- |\n| 1 | 2 |'],
    ['```ts\nconst a = 1\n```'],
    ['```embed\ndoc: flows/login.canvas.json\nnode: valid\n```'],
    ['[PRD](#/f/docs/prd%20auth.md)'],
    ['> kutipan'],
    ['---'],
    ['<p align="center">Tengah</p>'],
    ['<h2 align="right">Kanan</h2>'],
    ['Teks <span style="color:#ef4444">merah</span> dan <mark style="background:#fde68a">sorot</mark>.'],
    ['Teks <span style="font-size:18px">besar</span> dan <u>garis</u>.'],
  ])('stabil: %s', (md) => { expect(roundTrip(md)).toBe(md) })
})

describe('htmlToMarkdown dari HTML editor (Tiptap)', () => {
  it('tabel dengan colgroup & paragraf di sel', () => {
    const html = '<table style="min-width: 50px"><colgroup><col style="min-width: 25px"><col style="min-width: 25px"></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>A</p></th><th colspan="1" rowspan="1"><p>B | C</p></th></tr><tr><td colspan="1" rowspan="1"><p>1</p></td><td colspan="1" rowspan="1"><p>2</p></td></tr></tbody></table>'
    expect(htmlToMarkdown(html)).toBe('| A | B \\| C |\n| --- | --- |\n| 1 | 2 |')
  })
  it('task item Tiptap (label + div)', () => {
    const html = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>sudah</p></div></li><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>belum</p></div></li></ul>'
    expect(htmlToMarkdown(html)).toBe('- [x] sudah\n- [ ] belum')
  })
  it('daftar Tiptap dengan <p> di item tetap rapat', () => {
    expect(htmlToMarkdown('<ul><li><p>satu</p></li><li><p>dua</p><ul><li><p>anak</p></li></ul></li></ul>')).toBe('- satu\n- dua\n  - anak')
  })
  it('warna rgb → hex, highlight, ukuran, perataan', () => {
    expect(htmlToMarkdown('<p style="text-align: center;">a <span style="color: rgb(239, 68, 68); font-size: 18px;">b</span> <mark data-color="#fde68a" style="background-color: #fde68a; color: inherit;">c</mark></p>'))
      .toBe('<p align="center">a <span style="color:#ef4444;font-size:18px">b</span> <mark style="background:#fde68a">c</mark></p>')
  })
  it('embed kanvas', () => {
    expect(htmlToMarkdown('<p>a</p><div data-canvas-embed="" data-doc="x.canvas.json" data-node="k"></div><p>b</p>')).toBe('a\n\n```embed\ndoc: x.canvas.json\nnode: k\n```\n\nb')
  })
  it('link elemen absolut ditulis relatif', () => {
    expect(htmlToMarkdown('<p><a href="http://localhost:8790/#/f/a.canvas.json?node=x">x</a></p>')).toBe('[x](#/f/a.canvas.json?node=x)')
  })
  it('kosong → kosong', () => {
    expect(htmlToMarkdown('<p></p>')).toBe('')
  })
})

describe('detectUnsupported', () => {
  it('melaporkan konten tak didukung beserta barisnya', () => {
    expect(detectUnsupported('ok\n\n![img](a.png)\n\n<div class="x">y</div>\n\nteks[^1]').map((u) => [u.kind, u.line]))
      .toEqual([['gambar', 3], ['html', 5], ['footnote', 7]])
  })
  it('potongan yang didukung tidak dilaporkan', () => {
    expect(detectUnsupported('<span style="color:#ef4444">a</span> <mark style="background:#fde68a">b</mark> <u>c</u>\n\n<p align="center">d</p>')).toEqual([])
  })
  it('definisi link referensi dilaporkan', () => {
    expect(detectUnsupported('a\n\n[ref]: http://x').map((u) => u.kind)).toEqual(['referensi link'])
  })
  it('gambar & HTML di dalam sel tabel dilaporkan (temuan review I3)', () => {
    expect(detectUnsupported('| A | B |\n| --- | --- |\n| ![x](y.png) | <div>z</div> |').map((u) => [u.kind, u.line])).toEqual([['gambar', 3], ['html', 3]])
    expect(detectUnsupported('| A |\n| --- |\n| <span style="color:#ef4444">a</span> |')).toEqual([])
  })
  it('footnote di dalam blok kode tidak dilaporkan', () => {
    expect(detectUnsupported('```\nx[^1]\n```')).toEqual([])
  })
})

describe('docWriteText', () => {
  it('sama dengan baseline (isi awal setelah konversi editor) → null, tidak ditulis', () => {
    expect(docWriteText('# A', '# A')).toBeNull()
  })
  it('berbeda → ditulis dengan satu newline di akhir', () => {
    expect(docWriteText('# B', '# A')).toBe('# B\n')
    expect(docWriteText('', '# A')).toBe('')
  })
})

describe('file contoh examples/.specsight', () => {
  it.each([['prd-auth.md', prdMd], ['design-system.md', designMd]])('%s stabil lewat editor', (_name, md) => {
    expect(htmlToMarkdown(markdownToHtml(md))).toBe(md.trimEnd())
    expect(detectUnsupported(md)).toEqual([])
  })
})

describe('embed berspasi (temuan review C1)', () => {
  it('round-trip tidak memotong path', () => {
    const md = '```embed\ndoc: flows/Editor baru.canvas.json\nnode: a\n```'
    expect(htmlToMarkdown(markdownToHtml(md))).toBe(md)
  })
})
