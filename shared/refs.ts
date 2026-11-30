/**
 * Referensi antar file di `.specsight/`: embed (`doc: <path>` di blok ```embed) dan link `#/f/<path>`.
 * Path = path relatif terhadap `.specsight/` dengan pemisah `/`; di link setiap segmen di-encode.
 * Murni, dipakai browser (URL) dan server (rewrite saat rename/pindah).
 */

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const decodePath = (s: string) => { try { return s.split('/').map(decodeURIComponent).join('/') } catch { return null } }

export const filePathToHash = (path: string) => `#/f/${encodePath(path)}`

export function hashToFilePath(hash: string): string | null {
  const m = hash.match(/^#\/f\/([^?#]+)/)
  return m ? decodePath(m[1]) : null
}

/** Pemisah akhir path di dalam link: spasi, query, tanda kutip, kurung, dsb. */
export const LINK_PATH = String.raw`[^\s?#)"'\]<>\\]+`

/** `path` sama dengan `from`, atau berada di bawah folder `from` → path barunya; selain itu null. */
function moved(path: string, from: string, to: string): string | null {
  if (path === from) return to
  if (path.startsWith(from + '/')) return to + path.slice(from.length)
  return null
}

/** Ganti semua referensi ke `from` (file, atau folder beserta isinya) dengan `to`. */
export function rewriteRefs(text: string, from: string, to: string): string {
  return text
    .replace(/^([ \t]*doc[ \t]*[:=][ \t]*)(.+?)([ \t]*)$/gm, (all, head: string, path: string, tail: string) => {
      const next = moved(path, from, to)
      return next === null ? all : head + next + tail
    })
    .replace(new RegExp(String.raw`#\/f\/(${LINK_PATH})`, 'g'), (all, enc: string) => {
      const path = decodePath(enc)
      const next = path === null ? null : moved(path, from, to)
      return next === null ? all : filePathToHash(next)
    })
}
