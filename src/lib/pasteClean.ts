/**
 * Cleaner for HTML pasted from outside (Google Docs, Word, web pages) into the Doc editor.
 * External sources usually carry default black text, white background, fonts, and `pt` sizes
 * that make text nearly unreadable in the dark theme. "Colorful" colors (e.g. red) are kept.
 */

const NEUTRAL_NAMES = new Set([
  'black', 'white', 'gray', 'grey', 'silver', 'darkgray', 'darkgrey', 'dimgray', 'dimgrey', 'lightgray', 'lightgrey',
  'gainsboro', 'whitesmoke', 'snow', 'ghostwhite', 'windowtext', 'canvastext', 'auto', 'inherit', 'initial', 'currentcolor',
])

/** RGB from #rgb / #rrggbb / rgb() / rgba(); null for any other format. */
function parseRgb(v: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
  }
  const fn = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v)
  return fn ? [Number(fn[1]), Number(fn[2]), Number(fn[3])] : null
}

/** Black/white/gray (hueless) colors that are just the source document's "defaults". */
export function isNeutralColor(value: string): boolean {
  const v = value.trim().toLowerCase().replace(/\s*!important$/, '')
  if (NEUTRAL_NAMES.has(v)) return true
  const rgb = parseRgb(v)
  return rgb ? Math.max(...rgb) - Math.min(...rgb) <= 20 : false
}

/** Clean a single `style` attribute. Returns an empty string when nothing is left. */
export function cleanStyle(style: string): string {
  const kept: string[] = []
  for (const decl of style.split(';')) {
    const i = decl.indexOf(':')
    if (i < 0) continue
    const prop = decl.slice(0, i).trim().toLowerCase()
    const value = decl.slice(i + 1).trim()
    if (!prop || !value) continue
    if (prop.startsWith('mso-') || prop === 'font-family' || prop === 'font' || prop === 'background' || prop === 'background-color') continue
    if (prop === 'color' && isNeutralColor(value)) continue
    if (prop === 'font-size' && !/^\d+(\.\d+)?px$/i.test(value)) continue // pt, em, keyword (medium) from the source
    kept.push(`${prop}: ${value}`)
  }
  return kept.join('; ')
}

/** Whether the HTML comes from this editor itself (copy–paste between/within Docs) — its formatting is the user's choice, leave it alone. */
export const isInternalHtml = (html: string) => html.includes('data-pm-slice')

/** For `editorProps.transformPastedHTML`. */
export function cleanPastedHtml(html: string): string {
  if (isInternalHtml(html) || typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('o\\:p, style, meta, link, script').forEach((el) => el.remove())
  doc.body.querySelectorAll<HTMLElement>('[style], font, [bgcolor]').forEach((el) => {
    if (el.hasAttribute('style')) {
      const s = cleanStyle(el.getAttribute('style') ?? '')
      if (s) el.setAttribute('style', s)
      else el.removeAttribute('style')
    }
    el.removeAttribute('bgcolor')
    if (el.tagName === 'FONT') {
      // legacy <font color face size>: drop face/size, neutral colors are dropped too
      el.removeAttribute('face'); el.removeAttribute('size')
      const color = el.getAttribute('color')
      if (color && isNeutralColor(color)) el.removeAttribute('color')
    }
  })
  return doc.body.innerHTML
}
