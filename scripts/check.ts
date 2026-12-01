/**
 * `npm run check -- --dir <project>/.specsight`: check all Specsight files the way the browser opens them.
 * Errors (exit 1): broken JSON, embeds of files/elements that do not exist, Doc content that would be lost if the developer edits the Doc.
 * Warnings: normalization fixes. The resulting file state is recorded as already read by Claude (see feedback.ts).
 */
import { fileURLToPath } from 'node:url'
import { createFileStore } from '../server/files.ts'
import { parseArgs } from '../server/boot.ts'
import { normalizeCanvas, parseCanvasText } from '../src/lib/canvasFile.ts'
import { detectUnsupported } from '../src/lib/docMarkdown.ts'
import { findEmbeds } from '../src/lib/embed.ts'
import { displayName } from '../shared/fileApi.ts'
import { markSeen } from './feedback.ts'

export type Finding = { path: string; level: 'error' | 'warning'; message: string }

export async function checkDir(dir: string): Promise<Finding[]> {
  const store = createFileStore(dir)
  const files = (await store.tree()).filter((e) => e.kind !== 'folder')
  const out: Finding[] = []
  const nodeIds = new Map<string, Set<string> | null>()
  for (const f of files.filter((x) => x.kind === 'canvas')) {
    const text = (await store.readText(f.path)) ?? ''
    const p = parseCanvasText(text)
    if (!p.ok) { out.push({ path: f.path, level: 'error', message: `Invalid JSON (line ${p.line}, column ${p.column}): ${p.error}` }); nodeIds.set(f.path, null); continue }
    const c = normalizeCanvas(p.raw, displayName(f.path))
    for (const w of c.warnings) out.push({ path: f.path, level: 'warning', message: w })
    nodeIds.set(f.path, new Set(c.nodes.map((n) => n.id)))
  }
  for (const f of files.filter((x) => x.kind === 'doc')) {
    const md = (await store.readText(f.path)) ?? ''
    for (const e of findEmbeds(md)) {
      if (!nodeIds.has(e.doc)) out.push({ path: f.path, level: 'error', message: `Embed of a file that does not exist: ${e.doc}` })
      else if (e.node && nodeIds.get(e.doc) && !nodeIds.get(e.doc)!.has(e.node)) out.push({ path: f.path, level: 'error', message: `Embed of element "${e.node}" that does not exist in ${e.doc}` })
    }
    for (const u of detectUnsupported(md)) out.push({ path: f.path, level: 'error', message: `line ${u.line}: ${u.kind} is not supported by the editor and will be lost if the developer edits this Doc (${u.snippet})` })
  }
  return out
}

async function main() {
  const { dir } = parseArgs(process.argv.slice(2), process.env, process.cwd())
  const findings = await checkDir(dir)
  const files = (await createFileStore(dir).tree()).filter((e) => e.kind !== 'folder')
  for (const f of files) {
    const mine = findings.filter((x) => x.path === f.path)
    if (!mine.length) console.log(`✓ ${f.path}`)
    for (const x of mine) console.log(`${x.level === 'error' ? '✗' : '⚠'} ${f.path}: ${x.message}`)
  }
  const errors = findings.filter((x) => x.level === 'error').length
  console.log(`\n${files.length} files checked · ${errors} errors · ${findings.length - errors} warnings`)
  await markSeen(dir)
  process.exit(errors ? 1 : 0)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main()
