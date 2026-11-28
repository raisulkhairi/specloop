/**
 * Format Doc `*.md`: Markdown GFM + potongan HTML kecil untuk format yang tidak ada di Markdown.
 *
 *   warna      <span style="color:#ef4444">…</span>        (digabung dengan ukuran: color dulu, lalu font-size)
 *   ukuran     <span style="font-size:18px">…</span>
 *   sorotan    <mark style="background:#fde68a">…</mark>   (tanpa warna: <mark>…</mark>)
 *   garis      <u>…</u>
 *   perataan   <p align="center">…</p>, <h2 align="right">…</h2>  (isinya inline Markdown)
 *
 * `markdownToHtml` → HTML yang dibaca editor Tiptap; `htmlToMarkdown` ← `editor.getHTML()`.
 * `detectUnsupported` menandai isi yang tidak bisa direpresentasikan editor (akan hilang bila disimpan).
 */
import { Marked, marked as markedDefault, type Token, type Tokens } from 'marked'
import TurndownService from 'turndown'
import { embedSnippet, parseEmbed, type EmbedRef } from './embed'
import { relativizeElementLinks } from './elementLink'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** HTML untuk satu embed kanvas; dibaca oleh node `canvasEmbed` di editor. */
export function embedHtml(ref: EmbedRef): string {
  return `<div data-canvas-embed="" data-doc="${esc(ref.doc)}"${ref.node ? ` data-node="${esc(ref.node)}"` : ''}></div>`
}

const ALIGN_BLOCK = /^<(p|h[1-6]) align="(left|center|right|justify)">([\s\S]*)<\/\1>\s*$/

// ---------------------------------------------------------------- markdown → HTML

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
    html(token: Tokens.HTML | Tokens.Tag) {
      const m = token.block ? token.text.match(ALIGN_BLOCK) : null
      if (!m) return false
      return `<${m[1]} style="text-align:${m[2]}">${this.parser.parseInline(marked.Lexer.lexInline(m[3].trim()))}</${m[1]}>\n`
    },
  },
})

export function markdownToHtml(md: string): string {
  if (!md.trim()) return ''
  // editor membaca warna sorotan dari data-color
  return marked.parse(md, { async: false }).replace(/<mark style="background:\s*(#[0-9a-f]{3,8})">/gi, '<mark data-color="$1" style="background-color:$1">')
}

// ---------------------------------------------------------------- HTML → markdown

/** `rgb(239, 68, 68)` / `#EF4444` → `#ef4444`; selain itu apa adanya. */
function hexColor(v: string): string {
  const rgb = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  if (rgb) return '#' + rgb.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('')
  return v.trim().toLowerCase()
}

function styleOf(el: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (el.getAttribute('style') ?? '').split(';')) {
    const i = part.indexOf(':')
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim()
  }
  return out
}

const indent = (text: string, n: number) => text.replace(/\n(?=.)/g, '\n' + ' '.repeat(n))
/** isi item daftar dibuat rapat: paragraf di dalam item tidak dipisah baris kosong */
const tight = (content: string) => content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n{2,}/g, '\n')

function embedMarkdown(el: HTMLElement): string {
  const doc = el.getAttribute('data-doc')
  if (!doc) return ''
  const node = el.getAttribute('data-node')
  return '\n\n' + embedSnippet({ doc, ...(node ? { node } : {}) }) + '\n\n'
}

const td = new TurndownService({
  headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '*', strongDelimiter: '**', hr: '---',
  // div embed kanvas tidak berisi apa-apa → turndown menganggapnya kosong dan tidak memanggil rule biasa
  blankReplacement: (_c, n) => {
    const el = n as HTMLElement
    if (el.nodeName === 'DIV' && el.hasAttribute('data-canvas-embed')) return embedMarkdown(el)
    return (n as unknown as { isBlock: boolean }).isBlock ? '\n\n' : ''
  },
})

td.addRule('listItem', {
  filter: 'li',
  replacement: (content, n) => {
    const parent = n.parentNode as HTMLElement
    let prefix = '- '
    if (parent.nodeName === 'OL') {
      const start = Number(parent.getAttribute('start') ?? 1)
      prefix = `${start + Array.prototype.indexOf.call(parent.children, n)}. `
    }
    return prefix + indent(tight(content), prefix.length) + (n.nextSibling ? '\n' : '')
  },
})

// didaftarkan setelah listItem: rule yang ditambahkan belakangan diperiksa lebih dulu
td.addRule('taskItem', {
  filter: (n) => n.nodeName === 'LI' && (n as HTMLElement).getAttribute('data-type') === 'taskItem',
  replacement: (content, n) => {
    const checked = (n as HTMLElement).getAttribute('data-checked') === 'true'
    return `- [${checked ? 'x' : ' '}] ${indent(tight(content), 2)}\n`
  },
})

td.addRule('list', {
  filter: ['ul', 'ol'],
  replacement: (content, n) => {
    const nested = n.parentNode?.nodeName === 'LI'
    return nested ? '\n' + content.replace(/\n+$/, '') : '\n\n' + content.replace(/\n+$/, '') + '\n\n'
  },
})

td.addRule('table', {
  filter: 'table',
  replacement: (_c, n) => {
    const rows = Array.from((n as HTMLElement).querySelectorAll('tr'))
    if (!rows.length) return ''
    const cell = (c: Element) => td.turndown(c.innerHTML).replace(/\n+/g, '<br>').replace(/\|/g, '\\|').trim()
    const lines = rows.map((r) => `| ${Array.from(r.children).filter((c) => c.nodeName === 'TH' || c.nodeName === 'TD').map(cell).join(' | ')} |`)
    const cols = rows[0].children.length
    lines.splice(1, 0, `| ${Array(cols).fill('---').join(' | ')} |`)
    return '\n\n' + lines.join('\n') + '\n\n'
  },
})

td.addRule('strike', { filter: ['s', 'del', 'strike'] as (keyof HTMLElementTagNameMap)[], replacement: (c) => `~~${c}~~` })
td.addRule('underline', { filter: 'u', replacement: (c) => `<u>${c}</u>` })

td.addRule('textStyle', {
  filter: (n) => n.nodeName === 'SPAN' && !!(n as HTMLElement).getAttribute('style'),
  replacement: (c, n) => {
    const s = styleOf(n as HTMLElement)
    const parts = [s.color ? `color:${hexColor(s.color)}` : '', s['font-size'] ? `font-size:${s['font-size']}` : ''].filter(Boolean)
    return parts.length ? `<span style="${parts.join(';')}">${c}</span>` : c
  },
})

td.addRule('highlight', {
  filter: 'mark',
  replacement: (c, n) => {
    const el = n as HTMLElement
    const color = el.getAttribute('data-color') ?? styleOf(el)['background-color'] ?? styleOf(el).background
    return color ? `<mark style="background:${hexColor(color)}">${c}</mark>` : `<mark>${c}</mark>`
  },
})

td.addRule('aligned', {
  filter: (n) => /^(P|H[1-6])$/.test(n.nodeName) && ['center', 'right', 'justify'].includes(styleOf(n as HTMLElement)['text-align'] ?? ''),
  replacement: (c, n) => {
    const tag = n.nodeName.toLowerCase()
    return `\n\n<${tag} align="${styleOf(n as HTMLElement)['text-align']}">${c.trim()}</${tag}>\n\n`
  },
})

td.addRule('link', {
  filter: (n) => n.nodeName === 'A' && !!(n as HTMLElement).getAttribute('href'),
  replacement: (c, n) => `[${c}](${relativizeElementLinks((n as HTMLElement).getAttribute('href')!)})`,
})

// subscript/superscript tidak ada di Markdown: biarkan sebagai HTML
td.keep(['sub', 'sup'])

export function htmlToMarkdown(html: string): string {
  return td.turndown(html).trim()
}

// ---------------------------------------------------------------- konten tak didukung

export type Unsupported = { kind: string; line: number; snippet: string }

const ALLOWED_TAG = [
  /^<span style="(color:#[0-9a-f]{3,8})?(;?font-size:\d+(\.\d+)?px)?">$/i,
  /^<mark( style="background:#[0-9a-f]{3,8}")?>$/i,
  /^<\/(span|mark|u)>$/i,
  /^<u>$/i,
  /^<br\s*\/?>$/i,
]

function isAllowedHtml(t: Tokens.HTML | Tokens.Tag): boolean {
  const text = t.text.trim()
  if ('block' in t && t.block) return ALIGN_BLOCK.test(text)
  // tag penutup tidak dilaporkan sendiri: tag pembukanya sudah dilaporkan
  return text.startsWith('</') || ALLOWED_TAG.some((re) => re.test(text))
}

export function detectUnsupported(md: string): Unsupported[] {
  const out: Unsupported[] = []
  let cursor = 0
  const lineAt = (offset: number) => md.slice(0, offset).split('\n').length
  const report = (kind: string, raw: string) => {
    const at = md.indexOf(raw, cursor)
    const offset = at < 0 ? cursor : at
    out.push({ kind, line: lineAt(offset), snippet: raw.trim().slice(0, 80) })
  }
  const walk = (tokens: Token[]) => {
    for (const t of tokens) {
      if (t.type === 'code' || t.type === 'codespan') { const at = md.indexOf(t.raw, cursor); if (at >= 0) cursor = at + t.raw.length; continue }
      if (t.type === 'image') report('gambar', t.raw)
      else if (t.type === 'html' && !isAllowedHtml(t as Tokens.HTML)) report('html', t.raw)
      else if (t.type === 'def') report('referensi link', t.raw)
      else if (t.type === 'text' && /\[\^[^\]\s]+\]/.test(t.raw)) report('footnote', t.raw.match(/\[\^[^\]\s]+\]/)![0])
      if ('tokens' in t && t.tokens) walk(t.tokens)
      else if ('items' in t && Array.isArray(t.items)) walk(t.items as Token[])
      else if (t.type === 'table') {
        const tbl = t as Tokens.Table
        for (const cell of [...tbl.header, ...tbl.rows.flat()]) walk(cell.tokens)
      }
      if (t.type !== 'paragraph' && t.type !== 'list' && t.type !== 'list_item' && t.type !== 'blockquote' && t.type !== 'table') {
        const at = md.indexOf(t.raw, cursor)
        if (at >= 0) cursor = at + t.raw.length
      }
    }
  }
  walk(markedDefault.lexer(md))
  return out.sort((a, b) => a.line - b.line)
}

/**
 * Teks yang perlu ditulis ke file Doc, atau null bila tidak ada edit nyata.
 * `baseline` = Markdown hasil konversi isi editor tepat setelah file dimuat: transaksi editor yang tidak
 * mengubah isi (mis. klik yang merapikan tabel) tidak boleh menulis ulang file tulisan Claude.
 */
export function docWriteText(current: string, baseline: string): string | null {
  if (current === baseline) return null
  return current ? current + '\n' : ''
}
