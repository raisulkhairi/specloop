/** Semua contoh di dokumentasi skill harus benar-benar valid: Claude menyalinnya apa adanya. */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeCanvas, parseCanvasText } from '../src/lib/canvasFile'
import { detectUnsupported } from '../src/lib/docMarkdown'

const DOCS = ['reference/canvas-format.md', 'reference/doc-format.md', 'reference/recipes.md', 'SKILL.md']
const read = (p: string) => readFileSync(new URL(`../skills/specsight/${p}`, import.meta.url), 'utf8')
/** blok berpagar ```lang … ``` (pagar 3 backtick; contoh markdown yang memuat ``` memakai pagar 4 backtick) */
const blocks = (md: string, lang: string) => [...md.matchAll(new RegExp(`^(\`{3,4})${lang}\\n([\\s\\S]*?)^\\1$`, 'gm'))].map((m) => m[2])

describe.each(DOCS)('%s', (doc) => {
  const md = read(doc)
  it('contoh JSON kanvas valid tanpa warning', () => {
    for (const json of blocks(md, 'json')) {
      const p = parseCanvasText(json)
      expect(p.ok, json.slice(0, 80)).toBe(true)
      if (!p.ok) continue
      const raw = p.raw as { nodes?: unknown }
      // potongan satu node dibungkus jadi kanvas kecil
      const canvas = Array.isArray(raw.nodes) ? raw : { nodes: [raw], edges: [] }
      expect(normalizeCanvas(canvas, 'contoh').warnings, json.slice(0, 80)).toEqual([])
    }
  })
  it('contoh Doc Markdown tanpa konten tak didukung', () => {
    for (const body of blocks(md, 'markdown')) expect(detectUnsupported(body), body.slice(0, 80)).toEqual([])
  })
})

it('dokumentasi punya contoh untuk setiap type node', () => {
  const md = read('reference/canvas-format.md')
  expect(blocks(md, 'json').length).toBeGreaterThanOrEqual(10)
  expect(blocks(read('reference/recipes.md'), 'markdown').length).toBeGreaterThanOrEqual(2)
  for (const t of ['shape', 'sequence', 'table', 'api', 'tree', 'swimlane', 'frame', 'code', 'sticky', 'text', 'comment']) expect(md).toContain(`"type": "${t}"`)
})
