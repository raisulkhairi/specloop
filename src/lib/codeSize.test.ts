import { describe, expect, it } from 'vitest'
import { CODE_CHAR_W, CODE_INITIAL_MAX_W, CODE_MIN_W, displayCols, initialCodeWidth, wrapTokens, type Tok } from './codeSize'
import { makeNode } from './nodeFactory'
import { buildSvg } from './svgExport'

const text = (rows: Tok[][]) => rows.map((r) => r.map((t) => t.text).join(''))

describe('initialCodeWidth', () => {
  it('short code → minimum width (header still fits)', () => {
    expect(initialCodeWidth('x = 1')).toBe(CODE_MIN_W)
    expect(initialCodeWidth('')).toBe(CODE_MIN_W)
  })
  it('fits the longest line: 10 more characters = 10 × character width more', () => {
    const w1 = initialCodeWidth(`short\n${'a'.repeat(50)}`)
    const w2 = initialCodeWidth(`short\n${'a'.repeat(60)}`)
    expect(w1).toBeGreaterThan(CODE_MIN_W)
    expect(w2 - w1).toBeCloseTo(10 * CODE_CHAR_W, 0)
  })
  it('capped; longer lines get wrapped later', () => {
    expect(initialCodeWidth('x'.repeat(400))).toBe(CODE_INITIAL_MAX_W)
  })
  it('tabs count up to the next multiple of 4 columns', () => {
    expect(displayCols('\tx')).toBe(5)
    expect(displayCols('ab\tx')).toBe(5)
  })
  it('a new node uses that initial width', () => {
    const code = 'export function validateLogin(email, password) { return email.includes("@") }'
    expect(makeNode({ kind: 'code', code }, { x: 0, y: 0 }).width).toBe(initialCodeWidth(code))
  })
})

describe('wrapTokens (soft wrap like an editor)', () => {
  const t = (s: string, color = '#fff'): Tok => ({ text: s, color })
  it('a line that fits is unchanged', () => {
    const toks = [t('const'), t(' x = 1')]
    expect(wrapTokens(toks, 40)).toEqual([toks])
  })
  it('breaks at the last space that fits, token colors are kept', () => {
    const rows = wrapTokens([t('return', 'k'), t(' email.includes(x) && password.length >= 8', 's')], 20)
    expect(text(rows)).toEqual(['return ', 'email.includes(x) && ', 'password.length >= 8'])
    expect(rows[0][0]).toEqual({ text: 'return', color: 'k' })
    expect(rows.every((r) => r.every((x) => x.color === 'k' || x.color === 's'))).toBe(true)
  })
  it('words longer than the width are force-split; indentation is not a break point', () => {
    expect(text(wrapTokens([t('x'.repeat(25))], 10))).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)])
    expect(text(wrapTokens([t('    ' + 'y'.repeat(12))], 10))).toEqual(['    yyyyyy', 'yyyyyy'])
  })
  it('no text is lost / added', () => {
    const line = 'fetch(`/api/v1/users/${id}?include=profile,roles&limit=50`, { headers: { Authorization: token } })'
    expect(text(wrapTokens([t(line)], 17)).join('')).toBe(line)
  })
})

describe('export follows wrapping', () => {
  it('long line in a narrow code block → several lines in the SVG, line number only once', () => {
    const code = 'const message = "this line is much longer than the width of the narrow code block card"\nreturn message'
    const n = { ...makeNode({ kind: 'code', code, title: 'a.js' }, { x: 0, y: 0 }, 'c'), width: 300, height: 260 }
    const svg = buildSvg({ nodes: [n], edges: [] })!.svg
    const texts = [...svg.matchAll(/<text[^>]*font-size="12.5"[^>]*xml:space="preserve"[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))
    expect(texts.length).toBeGreaterThan(2)
    expect(texts.join('').replace(/&quot;/g, '"')).toBe(code.replace('\n', ''))
    expect(svg).toMatch(/text-anchor="end"[^>]*>1</)
    expect(svg).toMatch(/text-anchor="end"[^>]*>2</)
    expect(svg).not.toMatch(/text-anchor="end"[^>]*>3</)
  })
})
