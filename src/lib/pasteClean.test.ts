import { describe, expect, it } from 'vitest'
import { cleanPastedHtml, cleanStyle, isInternalHtml, isNeutralColor } from './pasteClean'

describe('isNeutralColor', () => {
  it('mengenali hitam/putih/abu dalam berbagai format', () => {
    for (const c of ['#000', '#000000', '#ffffff', 'rgb(0, 0, 0)', 'rgba(34,34,34,1)', '#434343', 'black', 'WindowText', 'white !important'])
      expect(isNeutralColor(c), c).toBe(true)
  })
  it('mempertahankan warna berona', () => {
    for (const c of ['#ff0000', 'rgb(17, 85, 204)', '#7c3aed', 'red', 'hsl(0 100% 50%)']) expect(isNeutralColor(c), c).toBe(false)
  })
})

describe('cleanStyle', () => {
  it('membuang gaya bawaan Google Docs', () => {
    const gdocs = 'font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;font-weight:700;font-style:normal;vertical-align:baseline;white-space:pre-wrap;'
    expect(cleanStyle(gdocs)).toBe('font-weight: 700; font-style: normal; vertical-align: baseline; white-space: pre-wrap')
  })
  it('membuang properti mso-* dari Word', () => {
    expect(cleanStyle("mso-bidi-font-family:Calibri; font-size:12.0pt; mso-ansi-language:EN-US")).toBe('')
  })
  it('mempertahankan warna berona dan ukuran px', () => {
    expect(cleanStyle('color: #e11d48; font-size: 20px; text-align: center')).toBe('color: #e11d48; font-size: 20px; text-align: center')
  })
  it('mengabaikan deklarasi rusak', () => {
    expect(cleanStyle(';;color;:red; text-align:')).toBe('')
  })
})

describe('cleanPastedHtml', () => {
  it('tidak mengubah HTML dari editor sendiri', () => {
    const html = '<p data-pm-slice="1 1 []"><span style="color: #000000">x</span></p>'
    expect(isInternalHtml(html)).toBe(true)
    expect(cleanPastedHtml(html)).toBe(html)
  })
})
