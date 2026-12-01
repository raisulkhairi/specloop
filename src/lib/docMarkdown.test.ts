import { describe, expect, it } from 'vitest'
import { detectUnsupported, docWriteText, embedHtml, htmlToMarkdown, markdownToHtml } from './docMarkdown'
import prdMd from '../../examples/.specsight/docs/prd-auth.md?raw'
import designMd from '../../examples/.specsight/docs/design-system.md?raw'

describe('markdownToHtml', () => {
  it('empty stays empty', () => {
    expect(markdownToHtml('  \n')).toBe('')
  })
  it('basic formatting becomes HTML', () => {
    const html = markdownToHtml('# Title\n\nText **bold** and *italic*.')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<em>italic</em>')
  })
  it('embed block becomes a canvas embed node', () => {
    const html = markdownToHtml('Start\n\n```embed\ndoc: flows/a.canvas.json\nnode: n_2\n```\n\nEnd')
    expect(html).toContain(embedHtml({ doc: 'flows/a.canvas.json', node: 'n_2' }))
    expect(html).not.toContain('<pre>')
  })
  it('a regular code block stays a code block', () => {
    expect(markdownToHtml('```js\nlet a = 1\n```')).toContain('<pre><code class="language-js">')
  })
  it('task list becomes taskList with checked state, without input', () => {
    const html = markdownToHtml('- [x] done\n- [ ] todo')
    expect(html).toContain('<ul data-type="taskList">')
    expect(html).toContain('<li data-type="taskItem" data-checked="true">done')
    expect(html).not.toContain('<input')
  })
  it('embed attributes are escaped', () => {
    expect(embedHtml({ doc: 'a"b' })).toBe('<div data-canvas-embed="" data-doc="a&quot;b"></div>')
  })
  it('HTML snippets are reshaped to what the editor reads', () => {
    expect(markdownToHtml('<p align="center">**Center**</p>')).toContain('<p style="text-align:center"><strong>Center</strong></p>')
    expect(markdownToHtml('a <mark style="background:#fde68a">b</mark>')).toContain('<mark data-color="#fde68a" style="background-color:#fde68a">b</mark>')
    expect(markdownToHtml('a <span style="color:#ef4444">b</span>')).toContain('<span style="color:#ef4444">b</span>')
  })
})

const roundTrip = (md: string) => htmlToMarkdown(markdownToHtml(md))

describe('round-trip markdown → html → markdown', () => {
  it.each([
    ['# Title\n\nParagraph with **bold**, *italic*, ~~strike~~ and `code`.'],
    ['## Sub\n\n### Another sub'],
    ['- one\n- two\n  - child'],
    ['1. a\n2. b'],
    ['- [ ] todo\n- [x] done'],
    ['| A | B |\n| --- | --- |\n| 1 | 2 |'],
    ['```ts\nconst a = 1\n```'],
    ['```embed\ndoc: flows/login.canvas.json\nnode: valid\n```'],
    ['[PRD](#/f/docs/prd%20auth.md)'],
    ['> quote'],
    ['---'],
    ['<p align="center">Center</p>'],
    ['<h2 align="right">Right</h2>'],
    ['Text <span style="color:#ef4444">red</span> and <mark style="background:#fde68a">highlight</mark>.'],
    ['Text <span style="font-size:18px">large</span> and <u>underline</u>.'],
  ])('stable: %s', (md) => { expect(roundTrip(md)).toBe(md) })
})

describe('htmlToMarkdown from editor HTML (Tiptap)', () => {
  it('table with colgroup & paragraphs in cells', () => {
    const html = '<table style="min-width: 50px"><colgroup><col style="min-width: 25px"><col style="min-width: 25px"></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>A</p></th><th colspan="1" rowspan="1"><p>B | C</p></th></tr><tr><td colspan="1" rowspan="1"><p>1</p></td><td colspan="1" rowspan="1"><p>2</p></td></tr></tbody></table>'
    expect(htmlToMarkdown(html)).toBe('| A | B \\| C |\n| --- | --- |\n| 1 | 2 |')
  })
  it('task item Tiptap (label + div)', () => {
    const html = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>todo</p></div></li></ul>'
    expect(htmlToMarkdown(html)).toBe('- [x] done\n- [ ] todo')
  })
  it('Tiptap list with <p> in items stays tight', () => {
    expect(htmlToMarkdown('<ul><li><p>one</p></li><li><p>two</p><ul><li><p>child</p></li></ul></li></ul>')).toBe('- one\n- two\n  - child')
  })
  it('rgb color → hex, highlight, size, alignment', () => {
    expect(htmlToMarkdown('<p style="text-align: center;">a <span style="color: rgb(239, 68, 68); font-size: 18px;">b</span> <mark data-color="#fde68a" style="background-color: #fde68a; color: inherit;">c</mark></p>'))
      .toBe('<p align="center">a <span style="color:#ef4444;font-size:18px">b</span> <mark style="background:#fde68a">c</mark></p>')
  })
  it('canvas embed', () => {
    expect(htmlToMarkdown('<p>a</p><div data-canvas-embed="" data-doc="x.canvas.json" data-node="k"></div><p>b</p>')).toBe('a\n\n```embed\ndoc: x.canvas.json\nnode: k\n```\n\nb')
  })
  it('absolute element link is written as relative', () => {
    expect(htmlToMarkdown('<p><a href="http://localhost:8790/#/f/a.canvas.json?node=x">x</a></p>')).toBe('[x](#/f/a.canvas.json?node=x)')
  })
  it('empty → empty', () => {
    expect(htmlToMarkdown('<p></p>')).toBe('')
  })
})

describe('detectUnsupported', () => {
  it('reports unsupported content with its line', () => {
    expect(detectUnsupported('ok\n\n![img](a.png)\n\n<div class="x">y</div>\n\ntext[^1]').map((u) => [u.kind, u.line]))
      .toEqual([['image', 3], ['html', 5], ['footnote', 7]])
  })
  it('supported snippets are not reported', () => {
    expect(detectUnsupported('<span style="color:#ef4444">a</span> <mark style="background:#fde68a">b</mark> <u>c</u>\n\n<p align="center">d</p>')).toEqual([])
  })
  it('reference link definitions are reported', () => {
    expect(detectUnsupported('a\n\n[ref]: http://x').map((u) => u.kind)).toEqual(['link reference'])
  })
  it('images & HTML inside table cells are reported (review finding I3)', () => {
    expect(detectUnsupported('| A | B |\n| --- | --- |\n| ![x](y.png) | <div>z</div> |').map((u) => [u.kind, u.line])).toEqual([['image', 3], ['html', 3]])
    expect(detectUnsupported('| A |\n| --- |\n| <span style="color:#ef4444">a</span> |')).toEqual([])
  })
  it('footnotes inside code blocks are not reported', () => {
    expect(detectUnsupported('```\nx[^1]\n```')).toEqual([])
  })
})

describe('docWriteText', () => {
  it('equal to baseline (initial content after editor conversion) → null, not written', () => {
    expect(docWriteText('# A', '# A')).toBeNull()
  })
  it('different → written with a single trailing newline', () => {
    expect(docWriteText('# B', '# A')).toBe('# B\n')
    expect(docWriteText('', '# A')).toBe('')
  })
})

describe('example files in examples/.specsight', () => {
  it.each([['prd-auth.md', prdMd], ['design-system.md', designMd]])('%s is stable through the editor', (_name, md) => {
    expect(htmlToMarkdown(markdownToHtml(md))).toBe(md.trimEnd())
    expect(detectUnsupported(md)).toEqual([])
  })
})

describe('embed with spaces (review finding C1)', () => {
  it('round-trip does not truncate the path', () => {
    const md = '```embed\ndoc: flows/New editor.canvas.json\nnode: a\n```'
    expect(htmlToMarkdown(markdownToHtml(md))).toBe(md)
  })
})
