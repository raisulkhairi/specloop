/** Every example in the skill docs must be truly valid: Claude copies them verbatim. */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeCanvas, parseCanvasText } from '../src/lib/canvasFile'
import { detectUnsupported } from '../src/lib/docMarkdown'

const DOCS = ['reference/canvas-format.md', 'reference/doc-format.md', 'reference/recipes.md', 'SKILL.md']
const read = (p: string) => readFileSync(new URL(`../skills/specsight/${p}`, import.meta.url), 'utf8')
/** fenced ```lang … ``` blocks (3-backtick fence; markdown examples that contain ``` use a 4-backtick fence) */
const blocks = (md: string, lang: string) => [...md.matchAll(new RegExp(`^(\`{3,4})${lang}\\n([\\s\\S]*?)^\\1$`, 'gm'))].map((m) => m[2])

describe.each(DOCS)('%s', (doc) => {
  const md = read(doc)
  it('canvas JSON examples are valid with no warnings', () => {
    for (const json of blocks(md, 'json')) {
      const p = parseCanvasText(json)
      expect(p.ok, json.slice(0, 80)).toBe(true)
      if (!p.ok) continue
      const raw = p.raw as { nodes?: unknown }
      // a single-node snippet is wrapped into a small canvas
      const canvas = Array.isArray(raw.nodes) ? raw : { nodes: [raw], edges: [] }
      expect(normalizeCanvas(canvas, 'example').warnings, json.slice(0, 80)).toEqual([])
    }
  })
  it('Doc Markdown examples have no unsupported content', () => {
    for (const body of blocks(md, 'markdown')) expect(detectUnsupported(body), body.slice(0, 80)).toEqual([])
  })
})

it('the docs have an example for every node type', () => {
  const md = read('reference/canvas-format.md')
  expect(blocks(md, 'json').length).toBeGreaterThanOrEqual(10)
  expect(blocks(read('reference/recipes.md'), 'markdown').length).toBeGreaterThanOrEqual(2)
  for (const t of ['shape', 'sequence', 'table', 'api', 'tree', 'swimlane', 'frame', 'code', 'sticky', 'text', 'comment']) expect(md).toContain(`"type": "${t}"`)
})
