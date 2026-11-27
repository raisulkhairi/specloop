/**
 * Referensi elemen kanvas di komentar (dari link elemen yang ditempel).
 * - Di kotak input user melihat teks biasa `@Label`; daftar referensi (label → id) disimpan terpisah.
 * - Saat dikirim, `@Label` yang masih utuh diubah ke bentuk pasti `@[Label](id)` — itu yang disimpan di thread.
 * - Token dirender sebagai chip yang bisa diklik.
 * Murni (tanpa React/store) supaya bisa diuji.
 */
import type { AppNode } from '../types'
import { nodeLabel } from './presentation'

export type Mention = { id: string; label: string }
export type Segment = { text: string } | { mention: Mention }

/** `@[Label](id)` — label tanpa ] dan baris baru, id tanpa ) dan spasi */
export const MENTION_RE = /@\[([^\]\n]+)\]\(([^)\s]+)\)/g

/** Label aman untuk token: satu baris, tanpa kurung siku, maks. 40 karakter. */
export function mentionLabel(n: AppNode): string {
  const raw = nodeLabel(n).replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim()
  const s = raw || n.id
  return s.length > 40 ? `${s.slice(0, 39)}…` : s
}

export const mentionToken = (m: Mention) => `@[${m.label}](${m.id})`

/**
 * Ubah setiap `@Label` di teks yang cocok dengan mention tercatat menjadi `@[Label](id)`.
 * Dibaca kiri → kanan; label terpanjang didahulukan; mention berlabel sama dipakai berurutan.
 * `@Label` yang sudah diedit user (tidak utuh lagi) dibiarkan sebagai teks biasa.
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

/** Pecah teks berisi token `@[Label](id)` menjadi potongan teks & mention (untuk render chip). */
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

/** Kebalikan encodeMentions (untuk mengedit): `@[Label](id)` → `@Label` + daftar referensinya. */
export function decodeMentions(text: string): { text: string; refs: Mention[] } {
  const refs: Mention[] = []
  const out = text.replace(MENTION_RE, (_, label: string, id: string) => { refs.push({ id, label }); return `@${label}` })
  return { text: out, refs }
}

