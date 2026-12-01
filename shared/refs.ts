/**
 * Cross-file references in `.specsight/`: embeds (`doc: <path>` in ```embed blocks) and `#/f/<path>` links.
 * Path = path relative to `.specsight/` with `/` separators; in links each segment is encoded.
 * Pure, used by the browser (URLs) and the server (rewrites on rename/move).
 */

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const decodePath = (s: string) => { try { return s.split('/').map(decodeURIComponent).join('/') } catch { return null } }

export const filePathToHash = (path: string) => `#/f/${encodePath(path)}`

export function hashToFilePath(hash: string): string | null {
  const m = hash.match(/^#\/f\/([^?#]+)/)
  return m ? decodePath(m[1]) : null
}

/** What ends a path inside a link: whitespace, query, quotes, brackets, etc. */
export const LINK_PATH = String.raw`[^\s?#)"'\]<>\\]+`

/** `path` equals `from`, or is under the `from` folder → its new path; otherwise null. */
function moved(path: string, from: string, to: string): string | null {
  if (path === from) return to
  if (path.startsWith(from + '/')) return to + path.slice(from.length)
  return null
}

/** Replace all references to `from` (a file, or a folder with its contents) with `to`. */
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
