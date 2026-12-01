/**
 * Code block sizing. The width is user-adjustable; lines longer than the node width are wrapped (soft wrap,
 * like EditorView.lineWrapping) — both in the editor and in exports. Computed without the DOM: JetBrains Mono (and fallback
 * monospace) is ~0.6em per character at 12.5px (index.css .cm-editor). Padding follows the CodeMirror base theme
 * (@codemirror/view): .cm-line 0 2px 0 6px, line number 0 3px 0 5px (min 20px).
 */
export const CODE_FONT_PX = 12.5
export const CODE_CHAR_W = CODE_FONT_PX * 0.6
export const CODE_TAB = 4
/** minimum width: the header (title + language picker + copy button) still fits */
export const CODE_MIN_W = 260
/** initial width cap for a new node; beyond this lines wrap (the user is free to widen it) */
export const CODE_INITIAL_MAX_W = 720

const NODE_BORDER = 2
const GUTTER_PAD = 3 + 5
const GUTTER_MIN = 20
const GUTTER_BORDER = 1
const LINE_PAD = 6 + 2
const CARET = 4 // caret at the end of the longest line
const V_SCROLLBAR = 12 // vertical scrollbar when the node is shorter than its content

/** Number of display columns in a line (tabs expand to multiples of CODE_TAB). */
export function displayCols(line: string): number {
  let col = 0
  for (const ch of line) col = ch === '\t' ? col + CODE_TAB - (col % CODE_TAB) : col + 1
  return col
}

/** Initial code block node width for `code`: fits the longest line, clamped to CODE_MIN_W…CODE_INITIAL_MAX_W. */
export function initialCodeWidth(code: string): number {
  const lines = code.split('\n')
  const cols = Math.max(0, ...lines.map(displayCols))
  const gutter = Math.max(GUTTER_MIN, String(Math.max(1, lines.length)).length * CODE_CHAR_W + GUTTER_PAD) + GUTTER_BORDER
  const ideal = Math.ceil(NODE_BORDER + gutter + LINE_PAD + cols * CODE_CHAR_W + CARET + V_SCROLLBAR)
  return Math.min(CODE_INITIAL_MAX_W, Math.max(CODE_MIN_W, ideal))
}

export type Tok = { text: string; color: string }

/**
 * Wrap one line of code (a sequence of colored tokens) into several display rows `maxCols` characters wide.
 * Like CodeMirror (overflow-wrap: anywhere): break after the last space that still fits; if there is none → break the word.
 */
export function wrapTokens(toks: Tok[], maxCols: number): Tok[][] {
  const max = Math.max(1, Math.floor(maxCols))
  const text = toks.map((t) => t.text).join('')
  if (text.length <= max) return [toks]
  // cut points (character indices) for each display row
  const cuts: number[] = []
  let start = 0
  while (text.length - start > max) {
    const slice = text.slice(start, start + max + 1)
    const sp = slice.lastIndexOf(' ', max)
    // leading spaces (indentation) are not a useful cut point
    const cut = sp > 0 && slice.slice(0, sp).trim() ? start + sp + 1 : start + max
    cuts.push(cut)
    start = cut
  }
  const rows: Tok[][] = []
  let row: Tok[] = [], pos = 0, next = 0
  for (const t of toks) {
    let s = t.text
    while (s) {
      const limit = next < cuts.length ? cuts[next] : Infinity
      const take = Math.min(s.length, limit - pos)
      if (take > 0) { row.push({ text: s.slice(0, take), color: t.color }); s = s.slice(take); pos += take }
      if (pos === limit) { rows.push(row); row = []; next++ }
    }
  }
  rows.push(row)
  return rows
}
