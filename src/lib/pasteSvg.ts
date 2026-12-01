/** Detect & convert pasted SVG (markup from Figma "Copy as SVG", icon sites, data URLs). */

const SVG_RE = /<svg[\s>][\s\S]*<\/svg>/i

/** Get `<svg>…</svg>` markup from clipboard text/HTML; `null` if there is none. */
export function extractSvgMarkup(text: string, html = ''): string | null {
  const t = text.trim().replace(/^<\?xml[^>]*\?>\s*/i, '').replace(/^<!DOCTYPE[^>]*>\s*/i, '')
  if (/^<svg[\s>]/i.test(t)) return t.match(SVG_RE)?.[0] ?? null
  // HTML whose content is a single inline <svg> (e.g. an element copied from the browser)
  const m = html.match(SVG_RE)
  if (m && !/<img[\s>]/i.test(html)) return m[0]
  return null
}

/** Make sure the xmlns attribute exists so the browser will render it as an image. */
export function normalizeSvg(svg: string): string {
  return /<svg[^>]*\sxmlns=/i.test(svg) ? svg : svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
}

export const svgMarkupToFile = (svg: string, name = 'pasted.svg') =>
  new File([normalizeSvg(svg)], name, { type: 'image/svg+xml' })

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+)(;base64)?,([\s\S]+)$/i

/** `data:image/...` → File; `null` if it is not an image data URL. */
export function dataUrlToFile(text: string): File | null {
  const m = text.trim().match(DATA_URL_RE)
  if (!m) return null
  const [, type, b64, body] = m
  let bytes: Uint8Array | string
  try {
    bytes = b64 ? Uint8Array.from(atob(body.replace(/\s/g, '')), (c) => c.charCodeAt(0)) : decodeURIComponent(body)
  } catch {
    return null
  }
  const ext = type.split('/')[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg')
  return new File([bytes as BlobPart], `pasted.${ext}`, { type: type.toLowerCase() })
}
