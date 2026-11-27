import { describe, expect, it } from 'vitest'
import { dataUrlToFile, extractSvgMarkup, normalizeSvg } from './pasteSvg'

const ICON = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>'

describe('extractSvgMarkup', () => {
  it('mengenali markup svg di teks, termasuk prolog xml/doctype', () => {
    expect(extractSvgMarkup(ICON)).toBe(ICON)
    expect(extractSvgMarkup(`<?xml version="1.0"?>\n<!DOCTYPE svg>\n${ICON}\n`)).toBe(ICON)
  })
  it('mengambil svg inline dari html clipboard', () => {
    expect(extractSvgMarkup('', `<div>${ICON}</div>`)).toBe(ICON)
  })
  it('mengabaikan teks biasa, kode yang menyebut <svg>, dan html dengan <img>', () => {
    expect(extractSvgMarkup('halo dunia')).toBeNull()
    expect(extractSvgMarkup(`const icon = \`${ICON}\``)).toBeNull()
    expect(extractSvgMarkup('', `<img src="a.png">${ICON}`)).toBeNull()
  })
})

describe('normalizeSvg', () => {
  it('menambah xmlns bila belum ada', () => {
    expect(normalizeSvg(ICON)).toContain('xmlns="http://www.w3.org/2000/svg"')
    const withNs = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
    expect(normalizeSvg(withNs)).toBe(withNs)
  })
})

describe('dataUrlToFile', () => {
  it('membaca data URL base64 dan url-encoded', async () => {
    const png = dataUrlToFile('data:image/png;base64,iVBORw0KGgo=')!
    expect(png.type).toBe('image/png')
    expect(png.name).toBe('pasted.png')
    expect(png.size).toBe(8)
    const svg = dataUrlToFile(`data:image/svg+xml,${encodeURIComponent(ICON)}`)!
    expect(svg.type).toBe('image/svg+xml')
    expect(await svg.text()).toBe(ICON)
  })
  it('menolak yang bukan data URL gambar', () => {
    expect(dataUrlToFile('data:text/plain,halo')).toBeNull()
    expect(dataUrlToFile('https://x.com/a.png')).toBeNull()
  })
})
