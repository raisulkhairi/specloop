import { highlightCode, tagHighlighter, tags as t } from '@lezer/highlight'
import type { Lang } from '../types'
import { loadLang } from './codeLang'

/** Satu potongan teks berwarna; satu baris = array potongan. */
export type CodeToken = { text: string; color: string }

/** Warna mengikuti tema Tokyo Night yang dipakai editor (@uiw/codemirror-theme-tokyo-night). */
export const CODE_FG = '#787c99'
const TOKYO = tagHighlighter([
  { tag: t.keyword, class: '#bb9af7' },
  { tag: [t.name, t.deleted, t.character, t.macroName], class: '#c0caf5' },
  { tag: [t.propertyName], class: '#7aa2f7' },
  { tag: [t.processingInstruction, t.string, t.inserted, t.special(t.string)], class: '#9ece6a' },
  { tag: [t.function(t.variableName), t.labelName], class: '#7aa2f7' },
  { tag: [t.color, t.constant(t.name), t.standard(t.name)], class: '#bb9af7' },
  { tag: [t.definition(t.name), t.separator], class: '#c0caf5' },
  { tag: [t.className], class: '#c0caf5' },
  { tag: [t.number, t.changed, t.annotation, t.modifier, t.self, t.namespace], class: '#ff9e64' },
  { tag: [t.typeName], class: '#0db9d7' },
  { tag: [t.operator, t.operatorKeyword], class: '#bb9af7' },
  { tag: [t.url, t.escape, t.regexp, t.link], class: '#b4f9f8' },
  { tag: [t.meta, t.comment], class: '#444b6a' },
])

type WithParser = { language?: { parser: { parse: (code: string) => Parameters<typeof highlightCode>[1] } } }

/** Pecah kode menjadi baris berwarna memakai parser CodeMirror yang sama dengan editor. */
export async function tokenizeCode(code: string, lang: Lang): Promise<CodeToken[][]> {
  const plain = () => code.split('\n').map((l) => (l ? [{ text: l, color: CODE_FG }] : []))
  try {
    const ext = (await loadLang(lang)) as WithParser
    const parser = ext.language?.parser
    if (!parser) return plain()
    const lines: CodeToken[][] = [[]]
    highlightCode(code, parser.parse(code), TOKYO,
      (text, cls) => lines[lines.length - 1].push({ text, color: cls.split(' ')[0] || CODE_FG }),
      () => lines.push([]))
    return lines
  } catch {
    return plain()
  }
}
