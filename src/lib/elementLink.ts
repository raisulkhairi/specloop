/**
 * Link elemen kanvas: URL yang membuka file & menyorot satu elemen, `<origin>/#/f/<path>?node=<id>`.
 * Yang disalin ke clipboard memakai origin (bisa dibuka di browser); yang disimpan di file berbentuk relatif,
 * karena port server bisa berubah. Ditempel di balasan komentar → jadi referensi elemen.
 * Murni (tanpa React/store) supaya bisa diuji.
 */
import { filePathToHash, hashToFilePath, LINK_PATH } from '../../shared/refs'

export type ElementRef = { doc: string; node: string }

export function elementLink(base: string, ref: ElementRef): string {
  return `${base}${filePathToHash(ref.doc)}?node=${encodeURIComponent(ref.node)}`
}

const NODE = String.raw`([^\s&#)"'\]<>]+)`
const LINK_RE = new RegExp(String.raw`(?:https?:\/\/[^\s#]*)?(#\/f\/${LINK_PATH})\?node=${NODE}`, 'g')
/** format lama (sebelum berbasis file): `http…#/p/<project>/<file>?node=<id>` */
const LEGACY_RE = new RegExp(String.raw`https?:\/\/[^\s#]*#\/p\/[^/\s?#]+\/([^/\s?#]+)\?node=${NODE}`, 'g')

const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

/** Semua link elemen di sebuah teks (urut kemunculan), beserta posisinya. */
export function findElementLinks(text: string): (ElementRef & { start: number; end: number })[] {
  const out: (ElementRef & { start: number; end: number })[] = []
  for (const m of text.matchAll(LINK_RE)) {
    const doc = hashToFilePath(m[1])
    if (doc !== null) out.push({ doc, node: decode(m[2]), start: m.index, end: m.index + m[0].length })
  }
  for (const m of text.matchAll(LEGACY_RE)) out.push({ doc: decode(m[1]), node: decode(m[2]), start: m.index, end: m.index + m[0].length })
  return out.sort((a, b) => a.start - b.start)
}

/** Link elemen ber-origin lokal → bentuk relatif `#/f/…` untuk disimpan di file. */
export function relativizeElementLinks(href: string): string {
  return href.match(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?[^#\s]*(#\/f\/\S*)$/)?.[1] ?? href
}

/** Hash router: pisahkan `?node=` dari path. `#/f/a/b.md?node=x` → { path: '#/f/a/b.md', node: 'x' } */
export function splitHash(hash: string): { path: string; node: string | null } {
  const i = hash.indexOf('?')
  if (i < 0) return { path: hash, node: null }
  const node = new URLSearchParams(hash.slice(i + 1)).get('node')
  return { path: hash.slice(0, i), node: node || null }
}

/**
 * Ganti link elemen milik file `currentDoc` dengan teks pengganti (mis. `@Label`).
 * Link ke file lain / node yang tidak ada dibiarkan. Mengembalikan teks baru + elemen yang dirujuk (urut).
 */
export function replaceElementLinks(
  text: string, currentDoc: string, labelOf: (nodeId: string) => string | null,
): { text: string; refs: { id: string; label: string }[]; foreign: number } {
  const refs: { id: string; label: string }[] = []
  let out = '', last = 0, foreign = 0
  for (const l of findElementLinks(text)) {
    const label = l.doc === currentDoc ? labelOf(l.node) : null
    if (!label) { if (l.doc !== currentDoc) foreign++; continue }
    out += text.slice(last, l.start) + `@${label}`
    refs.push({ id: l.node, label })
    last = l.end
  }
  return { text: out + text.slice(last), refs, foreign }
}
