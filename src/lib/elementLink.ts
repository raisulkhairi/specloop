/**
 * Link elemen kanvas: URL biasa yang membuka editor & menyorot satu elemen,
 * `<origin>/#/p/<project>/<file>?node=<id>`. Ditempel di balasan komentar → jadi referensi elemen.
 * Murni (tanpa React/store) supaya bisa diuji.
 */

export type ElementRef = { project: string; doc: string; node: string }

export function elementLink(base: string, ref: ElementRef): string {
  return `${base}#/p/${encodeURIComponent(ref.project)}/${encodeURIComponent(ref.doc)}?node=${encodeURIComponent(ref.node)}`
}

const LINK_RE = /https?:\/\/[^\s#]*#\/p\/([^/\s?#]+)\/([^/\s?#]+)\?node=([^\s&#]+)/g

/** Semua link elemen di sebuah teks (urut kemunculan), beserta posisinya. */
export function findElementLinks(text: string): (ElementRef & { start: number; end: number })[] {
  return [...text.matchAll(LINK_RE)].map((m) => ({
    project: decodeURIComponent(m[1]), doc: decodeURIComponent(m[2]), node: decodeURIComponent(m[3]),
    start: m.index, end: m.index + m[0].length,
  }))
}

/** Hash router: pisahkan `?node=` dari path. `#/p/a/b?node=x` → { path: '#/p/a/b', node: 'x' } */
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
