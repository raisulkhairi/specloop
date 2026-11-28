/**
 * Feedback developer untuk Claude: komentar yang belum selesai dan perubahan file sejak terakhir dibaca.
 * Murni (tanpa React/store/fs) supaya dipakai bersama skrip `feedback` dan panel Komentar di browser.
 */
import type { AppNode, CommentMsg } from '../types'
import { mentionLabel } from './mentions'

export type OpenComment = { id: string; target?: string; targetLabel?: string; thread: CommentMsg[] }

/** Komentar yang belum ditandai selesai, berurutan seperti di file. */
export function openComments(nodes: AppNode[]): OpenComment[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out: OpenComment[] = []
  for (const n of nodes) {
    if (n.type !== 'comment' || n.data.resolved || !n.data.thread.length) continue
    const t = n.data.target
    out.push(t ? { id: n.id, target: t, targetLabel: byId.has(t) ? mentionLabel(byId.get(t)!) : undefined, thread: n.data.thread } : { id: n.id, thread: n.data.thread })
  }
  return out
}

const MAX_CELLS = 4_000_000

/** Diff per baris (LCS) dengan `context` baris di sekitar perubahan. Isi sama → ''. */
export function lineDiff(before: string, after: string, context = 2): string {
  if (before === after) return ''
  const split = (s: string) => (s === '' ? [] : s.replace(/\n$/, '').split('\n'))
  const a = split(before), b = split(after)
  if (a.length * b.length > MAX_CELLS) return `(file besar: ${a.length} → ${b.length} baris; baca filenya langsung)`
  // lcs[i][j] = panjang LCS a[i..] & b[j..]
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  }
  type Op = { kind: ' ' | '-' | '+'; text: string; line: number }
  const ops: Op[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { ops.push({ kind: ' ', text: a[i], line: j + 1 }); i++; j++ }
    else if (i < a.length && (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])) { ops.push({ kind: '-', text: a[i], line: j + 1 }); i++ }
    else { ops.push({ kind: '+', text: b[j], line: j + 1 }); j++ }
  }
  // tampilkan hanya baris berubah + konteks; hunk dipisah bila jaraknya jauh
  const keep = ops.map(() => false)
  ops.forEach((o, k) => { if (o.kind !== ' ') for (let d = -context; d <= context; d++) if (ops[k + d]) keep[k + d] = true })
  const out: string[] = []
  ops.forEach((o, k) => {
    if (!keep[k]) return
    if (k === 0 || !keep[k - 1]) out.push(`@@ baris ${o.line} @@`)
    out.push(`${o.kind} ${o.text}`)
  })
  return out.join('\n')
}
