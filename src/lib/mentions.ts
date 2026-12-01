/**
 * Canvas element references in comments (from pasted element links).
 * - In the input box the user sees plain `@Label` text; the reference list (label → id) is kept separately.
 * - On send, any `@Label` still intact is converted to the exact form `@[Label](id)` — that is what the thread stores.
 * - Tokens render as clickable chips.
 * Pure (no React/store) so it can be tested.
 */
import type { AppNode } from '../types'
import { nodeLabel } from './presentation'

export type Mention = { id: string; label: string }
export type Segment = { text: string } | { mention: Mention }

/** `@[Label](id)` — label without ] or newlines, id without ) or spaces */
export const MENTION_RE = /@\[([^\]\n]+)\]\(([^)\s]+)\)/g

/** Token-safe label: single line, no square brackets, max. 40 characters. */
export function mentionLabel(n: AppNode): string {
  const raw = nodeLabel(n).replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim()
  const s = raw || n.id
  return s.length > 40 ? `${s.slice(0, 39)}…` : s
}

export const mentionToken = (m: Mention) => `@[${m.label}](${m.id})`

/**
 * Convert every `@Label` in the text that matches a recorded mention into `@[Label](id)`.
 * Read left → right; the longest label wins; mentions with the same label are used in order.
 * A `@Label` the user has edited (no longer intact) is left as plain text.
 */
export function encodeMentions(text: string, mentions: Mention[]): string {
  if (!mentions.length) return text
  const pool = [...mentions]
  let out = ''
  for (let i = 0; i < text.length; ) {
    if (text[i] === '@') {
      const candidates = pool
        .map((m, k) => ({ m, k }))
        .filter(({ m }) => text.startsWith(m.label, i + 1))
        .sort((a, b) => b.m.label.length - a.m.label.length)
      const hit = candidates[0]
      if (hit) {
        out += mentionToken(hit.m)
        pool.splice(hit.k, 1)
        i += 1 + hit.m.label.length
        continue
      }
    }
    out += text[i++]
  }
  return out
}

/** Split text containing `@[Label](id)` tokens into text & mention segments (for rendering chips). */
export function parseMentions(text: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  for (const m of text.matchAll(MENTION_RE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    out.push({ mention: { label: m[1], id: m[2] } })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

/** Inverse of encodeMentions (for editing): `@[Label](id)` → `@Label` + its reference list. */
export function decodeMentions(text: string): { text: string; refs: Mention[] } {
  const refs: Mention[] = []
  const out = text.replace(MENTION_RE, (_, label: string, id: string) => { refs.push({ id, label }); return `@${label}` })
  return { text: out, refs }
}

