/**
 * Konversi isi Doc lama (markdown) ke HTML editor rich-text. Dipakai sekali saat doc lama dibuka;
 * setelah itu doc disimpan sebagai HTML (`format: 'html'`).
 */
import { Marked, type Tokens } from 'marked'
import { parseEmbed } from './embed'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** HTML untuk satu embed kanvas; dibaca oleh node `canvasEmbed` di editor. */
export function embedHtml(ref: { doc: string; node?: string }): string {
  return `<div data-canvas-embed="" data-doc="${esc(ref.doc)}"${ref.node ? ` data-node="${esc(ref.node)}"` : ''}></div>`
}

const marked = new Marked({ gfm: true })
marked.use({
  renderer: {
    code(token: Tokens.Code) {
      if (token.lang === 'embed') {
        const ref = parseEmbed(token.text)
        if (ref) return embedHtml(ref)
      }
      return false // pakai renderer bawaan
    },
    // checkbox ditulis lewat atribut data-checked pada taskItem
    checkbox() { return '' },
    list(token: Tokens.List) {
      if (!token.items.some((i) => i.task)) return false
      const items = token.items.map((i) => `<li data-type="taskItem" data-checked="${i.checked ? 'true' : 'false'}">${this.parser.parse(i.tokens)}</li>`)
      return `<ul data-type="taskList">${items.join('')}</ul>\n`
    },
  },
})

export function markdownToHtml(md: string): string {
  if (!md.trim()) return ''
  return marked.parse(md, { async: false })
}
