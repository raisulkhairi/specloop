import { describe, expect, it } from 'vitest'
import { CODE_CHAR_W, CODE_INITIAL_MAX_W, CODE_MIN_W, displayCols, initialCodeWidth, wrapTokens, type Tok } from './codeSize'
import { makeNode } from './nodeFactory'
import { buildSvg } from './svgExport'

const text = (rows: Tok[][]) => rows.map((r) => r.map((t) => t.text).join(''))

describe('initialCodeWidth', () => {
  it('kode pendek → lebar minimum (header tetap muat)', () => {
    expect(initialCodeWidth('x = 1')).toBe(CODE_MIN_W)
    expect(initialCodeWidth('')).toBe(CODE_MIN_W)
  })
  it('pas dengan baris terpanjang: tambah 10 karakter = tambah 10 × lebar karakter', () => {
    const w1 = initialCodeWidth(`short\n${'a'.repeat(50)}`)
    const w2 = initialCodeWidth(`short\n${'a'.repeat(60)}`)
    expect(w1).toBeGreaterThan(CODE_MIN_W)
    expect(w2 - w1).toBeCloseTo(10 * CODE_CHAR_W, 0)
  })
  it('dibatasi; baris yang lebih panjang nanti dibungkus', () => {
    expect(initialCodeWidth('x'.repeat(400))).toBe(CODE_INITIAL_MAX_W)
  })
  it('tab dihitung sampai kelipatan 4 kolom', () => {
    expect(displayCols('\tx')).toBe(5)
    expect(displayCols('ab\tx')).toBe(5)
  })
  it('node baru memakai lebar awal itu', () => {
    const code = 'export function validateLogin(email, password) { return email.includes("@") }'
    expect(makeNode({ kind: 'code', code }, { x: 0, y: 0 }).width).toBe(initialCodeWidth(code))
  })
})

describe('wrapTokens (soft wrap seperti editor)', () => {
  const t = (s: string, color = '#fff'): Tok => ({ text: s, color })
  it('baris yang muat tidak diubah', () => {
    const toks = [t('const'), t(' x = 1')]
    expect(wrapTokens(toks, 40)).toEqual([toks])
  })
  it('putus di spasi terakhir yang muat, warna token tetap', () => {
    const rows = wrapTokens([t('return', 'k'), t(' email.includes(x) && password.length >= 8', 's')], 20)
    expect(text(rows)).toEqual(['return ', 'email.includes(x) && ', 'password.length >= 8'])
    expect(rows[0][0]).toEqual({ text: 'return', color: 'k' })
    expect(rows.every((r) => r.every((x) => x.color === 'k' || x.color === 's'))).toBe(true)
  })
  it('kata yang lebih panjang dari lebar dipotong paksa; indentasi bukan titik potong', () => {
    expect(text(wrapTokens([t('x'.repeat(25))], 10))).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)])
    expect(text(wrapTokens([t('    ' + 'y'.repeat(12))], 10))).toEqual(['    yyyyyy', 'yyyyyy'])
  })
  it('isi teks tidak hilang / bertambah', () => {
    const line = 'fetch(`/api/v1/users/${id}?include=profile,roles&limit=50`, { headers: { Authorization: token } })'
    expect(text(wrapTokens([t(line)], 17)).join('')).toBe(line)
  })
})

describe('export mengikuti wrap', () => {
  it('baris panjang di code block sempit → beberapa baris di SVG, nomor baris hanya sekali', () => {
    const code = 'const message = "baris ini jauh lebih panjang daripada lebar kartu code block yang sempit"\nreturn message'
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
