import { describe, expect, it } from 'vitest'
import { dataUrlToFile, extractSvgMarkup, normalizeSvg } from './pasteSvg'

const ICON = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>'

describe('extractSvgMarkup', () => {
  it('recognizes svg markup in text, including an xml/doctype prolog', () => {
    expect(extractSvgMarkup(ICON)).toBe(ICON)
    expect(extractSvgMarkup(`<?xml version="1.0"?>\n<!DOCTYPE svg>\n${ICON}\n`)).toBe(ICON)
  })
  it('takes inline svg from clipboard html', () => {
    expect(extractSvgMarkup('', `<div>${ICON}</div>`)).toBe(ICON)
  })
  it('ignores plain text, code that mentions <svg>, and html with <img>', () => {
    expect(extractSvgMarkup('hello world')).toBeNull()
    expect(extractSvgMarkup(`const icon = \`${ICON}\``)).toBeNull()
    expect(extractSvgMarkup('', `<img src="a.png">${ICON}`)).toBeNull()
  })
})

describe('normalizeSvg', () => {
  it('adds xmlns when missing', () => {
    expect(normalizeSvg(ICON)).toContain('xmlns="http://www.w3.org/2000/svg"')
    const withNs = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
    expect(normalizeSvg(withNs)).toBe(withNs)
  })
})

describe('dataUrlToFile', () => {
  it('reads base64 and url-encoded data URLs', async () => {
    const png = dataUrlToFile('data:image/png;base64,iVBORw0KGgo=')!
    expect(png.type).toBe('image/png')
    expect(png.name).toBe('pasted.png')
    expect(png.size).toBe(8)
    const svg = dataUrlToFile(`data:image/svg+xml,${encodeURIComponent(ICON)}`)!
    expect(svg.type).toBe('image/svg+xml')
    expect(await svg.text()).toBe(ICON)
  })
  it('rejects anything that is not an image data URL', () => {
    expect(dataUrlToFile('data:text/plain,hello')).toBeNull()
    expect(dataUrlToFile('https://x.com/a.png')).toBeNull()
  })
})
