import { describe, expect, it } from 'vitest'
import { cleanPastedHtml, cleanStyle, isInternalHtml, isNeutralColor } from './pasteClean'

describe('isNeutralColor', () => {
  it('recognizes black/white/gray in various formats', () => {
    for (const c of ['#000', '#000000', '#ffffff', 'rgb(0, 0, 0)', 'rgba(34,34,34,1)', '#434343', 'black', 'WindowText', 'white !important'])
      expect(isNeutralColor(c), c).toBe(true)
  })
  it('keeps hued colors', () => {
    for (const c of ['#ff0000', 'rgb(17, 85, 204)', '#7c3aed', 'red', 'hsl(0 100% 50%)']) expect(isNeutralColor(c), c).toBe(false)
  })
})

describe('cleanStyle', () => {
  it('strips Google Docs default styles', () => {
    const gdocs = 'font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;font-weight:700;font-style:normal;vertical-align:baseline;white-space:pre-wrap;'
    expect(cleanStyle(gdocs)).toBe('font-weight: 700; font-style: normal; vertical-align: baseline; white-space: pre-wrap')
  })
  it('strips mso-* properties from Word', () => {
    expect(cleanStyle("mso-bidi-font-family:Calibri; font-size:12.0pt; mso-ansi-language:EN-US")).toBe('')
  })
  it('keeps hued colors and px sizes', () => {
    expect(cleanStyle('color: #e11d48; font-size: 20px; text-align: center')).toBe('color: #e11d48; font-size: 20px; text-align: center')
  })
  it('ignores malformed declarations', () => {
    expect(cleanStyle(';;color;:red; text-align:')).toBe('')
  })
})

describe('cleanPastedHtml', () => {
  it('does not modify HTML from our own editor', () => {
    const html = '<p data-pm-slice="1 1 []"><span style="color: #000000">x</span></p>'
    expect(isInternalHtml(html)).toBe(true)
    expect(cleanPastedHtml(html)).toBe(html)
  })
})
