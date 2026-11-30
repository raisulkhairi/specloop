/**
 * `npm run feedback -- --dir <project>/.specsight [--peek]`: apa yang dikerjakan developer di browser sejak
 * Claude terakhir membaca — komentar yang belum selesai + diff file yang berubah. Setelah dicetak, keadaan
 * sekarang dicatat sebagai "sudah dibaca" (kecuali `--peek`). `check` juga mencatatnya, supaya tulisan
 * Claude sendiri tidak muncul sebagai perubahan.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createFileStore, HISTORY_DIR } from '../server/files.ts'
import { parseArgs } from '../server/boot.ts'
import { normalizeCanvas, parseCanvasText } from '../src/lib/canvasFile.ts'
import { lineDiff, openComments, type OpenComment } from '../src/lib/feedback.ts'
import { displayName } from '../shared/fileApi.ts'

/** salinan isi file saat terakhir dibaca Claude (di folder .history yang di-gitignore & diabaikan watcher) */
export const SEEN_FILE = `${HISTORY_DIR}/claude-seen.json`

export type Change = { path: string; status: 'changed' | 'added' | 'removed'; diff: string }
export type Feedback = { comments: { path: string; items: OpenComment[] }[]; changes: Change[]; firstRun: boolean }

async function snapshot(dir: string): Promise<Map<string, string>> {
  const store = createFileStore(dir)
  const out = new Map<string, string>()
  for (const e of await store.tree()) {
    if (e.kind === 'folder') continue
    const text = await store.readText(e.path)
    if (text !== null) out.set(e.path, text)
  }
  return out
}

export async function markSeen(dir: string): Promise<void> {
  const file = join(dir, SEEN_FILE)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(Object.fromEntries(await snapshot(dir))))
}

async function readSeen(dir: string): Promise<Map<string, string> | null> {
  try { return new Map(Object.entries(JSON.parse(await readFile(join(dir, SEEN_FILE), 'utf8')) as Record<string, string>)) } catch { return null }
}

export async function collectFeedback(dir: string): Promise<Feedback> {
  const now = await snapshot(dir)
  const comments: Feedback['comments'] = []
  for (const [path, text] of now) {
    if (!path.endsWith('.canvas.json')) continue
    const p = parseCanvasText(text)
    if (!p.ok) continue
    const items = openComments(normalizeCanvas(p.raw, displayName(path)).nodes)
    if (items.length) comments.push({ path, items })
  }
  const seen = await readSeen(dir)
  const changes: Change[] = []
  if (seen) {
    for (const [path, text] of now) {
      if (!seen.has(path)) changes.push({ path, status: 'added', diff: lineDiff('', text) })
      else if (seen.get(path) !== text) changes.push({ path, status: 'changed', diff: lineDiff(seen.get(path)!, text) })
    }
    for (const path of seen.keys()) if (!now.has(path)) changes.push({ path, status: 'removed', diff: '' })
    const order = { added: 0, changed: 1, removed: 2 }
    changes.sort((a, b) => order[a.status] - order[b.status] || a.path.localeCompare(b.path))
  }
  return { comments, changes, firstRun: !seen }
}

const indent = (s: string, pad = '    ') => s.split('\n').map((l) => pad + l).join('\n')

export function formatFeedback(r: Feedback): string {
  const out: string[] = []
  const total = r.comments.reduce((n, c) => n + c.items.length, 0)
  if (total) {
    out.push(`Komentar terbuka (${total}):`)
    for (const c of r.comments) {
      out.push(`\n${c.path}`)
      for (const it of c.items) {
        const on = it.target ? (it.targetLabel ? ` pada "${it.targetLabel}" (${it.target})` : ` pada ${it.target} (elemen sudah tidak ada)`) : ' (umum)'
        out.push(`  • [${it.id}]${on}`)
        for (const m of it.thread) out.push(indent(m.text.replace(/@\[([^\]]+)\]\([^)]+\)/g, '@$1'), '      '))
      }
    }
  } else out.push('Tidak ada komentar terbuka.')
  out.push('')
  if (r.firstRun) out.push('Perubahan: belum pernah dicatat — jalankan `check` atau `feedback` sekali, lalu perubahan berikutnya akan terlihat di sini.')
  else if (!r.changes.length) out.push('Tidak ada file yang diubah sejak terakhir dibaca.')
  else {
    out.push(`File yang diubah sejak terakhir dibaca (${r.changes.length}):`)
    const label = { added: 'baru', changed: 'diubah', removed: 'dihapus' }
    for (const c of r.changes) {
      out.push(`\n${label[c.status]}: ${c.path}`)
      if (c.diff) out.push(indent(c.diff))
    }
  }
  return out.join('\n')
}

async function main() {
  const argv = process.argv.slice(2)
  const { dir } = parseArgs(argv, process.env, process.cwd())
  console.log(formatFeedback(await collectFeedback(dir)))
  if (!argv.includes('--peek')) await markSeen(dir)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main()
