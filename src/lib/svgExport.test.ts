import { describe, expect, it } from 'vitest'
import type { AppEdge, AppNode } from '../types'
import { makeNode } from './nodeFactory'
import { approxMeasure, buildSvg, exportedNodes, paint, sideDir, wrapText } from './svgExport'
import type { Route } from './router'

/** Pemeriksa XML minimal: tag seimbang & atribut berkutip (vitest berjalan tanpa DOMParser). */
function assertWellFormed(xml: string) {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '')
  const stack: string[] = []
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|<|>/g
  let m: RegExpExecArray | null
  let text = body
  while ((m = re.exec(body))) {
    if (m[0] === '<' || m[0] === '>') throw new Error(`karakter < atau > mentah di posisi ${m.index}: …${body.slice(m.index - 30, m.index + 30)}…`)
    const [, close, name, , self] = m
    if (self) continue
    if (close) { const top = stack.pop(); if (top !== name) throw new Error(`</${name}> menutup <${top}>`) }
    else stack.push(name)
    text = text.replace(m[0], '')
  }
  expect(stack).toEqual([])
}

const shape = (id: string, x: number, y: number, label = id, selected = false) => ({ ...makeNode({ kind: 'shape', shape: 'decision', label }, { x, y }, id), selected })
const edge = (s: string, t: string, label?: string, data?: AppEdge['data']): AppEdge => ({ id: `${s}-${t}`, source: s, target: t, type: 'floating', ...(label ? { label } : {}), ...(data ? { data } : {}) })

function everyKind(): { nodes: AppNode[]; edges: AppEdge[] } {
  const nodes: AppNode[] = [
    makeNode({ kind: 'frame', title: 'Grup <A & B>', members: ['a', 'b'], width: 700, height: 300 }, { x: -20, y: -60 }, 'f'),
    shape('a', 0, 0, 'Valid & "aman" <ya>?'),
    makeNode({ kind: 'shape', shape: 'database', label: 'Simpan order ke database utama yang sangat panjang sekali' }, { x: 400, y: 0 }, 'b'),
    makeNode({ kind: 'code', title: 'app.ts', code: 'const x = 1 < 2 && "a"\n\n  return x', language: 'typescript' }, { x: 0, y: 400 }, 'c'),
    makeNode({ kind: 'text', text: 'Judul\nBaris dua', fontSize: 28 }, { x: 0, y: -200 }, 't'),
    makeNode({ kind: 'sticky', text: 'Catatan penting untuk tim' }, { x: 800, y: 0 }, 's'),
    makeNode({ kind: 'image', imageId: 'img1', name: 'foto.png', width: 200, height: 100 }, { x: 800, y: 300 }, 'i'),
    makeNode({ kind: 'arrow', style: { arrow: 'both', dashed: true } }, { x: 600, y: 600 }, 'arr'),
    makeNode({ kind: 'sequence', source: 'title: Login\nautonumber\nbox Aqua Klien\nactor U as User\nend\ndatabase DB\nqueue Q\nU->>API: POST /login <x>\nnote over API: cek & validasi\nalt ok\n  API-->>U: 200\nelse gagal\n  API-->>U: 401\nend\ncreate participant W\nAPI->>W: spawn\ndestroy W\nAPI-)W: stop' }, { x: 0, y: 800 }, 'seq'),
  ]
  return { nodes, edges: [edge('a', 'b', 'Ya'), edge('b', 'c', 'Tidak', { color: '#ef4444', dashed: true, arrow: 'both' }), edge('c', 's', 'catatan <1>')] }
}

describe('paint', () => {
  it.each([
    ['#7c3aed', 1, { color: '#7c3aed', opacity: 1 }],
    ['#7C3AED1f', 1, { color: '#7c3aed', opacity: 0.122 }],
    ['#abc', 0.5, { color: '#aabbcc', opacity: 0.5 }],
    ['#abc8', 1, { color: '#aabbcc', opacity: 0.533 }],
    ['Aqua', 0.08, { color: 'Aqua', opacity: 0.08 }],
  ] as const)('%s × %s', (c, a, out) => expect(paint(c, a)).toEqual(out))
})

describe('wrapText', () => {
  const f = { size: 10, weight: 400 }
  it('membungkus per kata, menghormati \\n, memotong kata yang terlalu panjang', () => {
    expect(wrapText('satu dua tiga empat', 50, f, approxMeasure)).toEqual(['satu dua', 'tiga', 'empat'])
    expect(wrapText('a\nb', 1000, f, approxMeasure)).toEqual(['a', 'b'])
    expect(wrapText('abcdefghijkl', 30, f, approxMeasure)).toEqual(['abcde', 'fghij', 'kl'])
  })
})

describe('sideDir', () => {
  it('ujung panah mengarah masuk ke sisi node', () => {
    expect(sideDir('top')).toEqual({ x: 0, y: 1 })
    expect(sideDir('left')).toEqual({ x: 1, y: 0 })
  })
})

describe('buildSvg', () => {
  it('semua jenis node: XML valid, vektor murni, teks ter-escape', () => {
    const { nodes, edges } = everyKind()
    const out = buildSvg({ nodes, edges, images: { img1: 'data:image/png;base64,AAAA' }, code: { c: [[{ text: 'const', color: '#bb9af7' }, { text: ' x = 1 < 2', color: '#c0caf5' }], [], [{ text: '  return x', color: '#c0caf5' }]] } })!
    assertWellFormed(out.svg)
    expect(out.svg).not.toMatch(/foreignObject|<marker|<style|class=/)
    expect(out.svg).not.toMatch(/#[0-9a-fA-F]{8}\b/) // warna 8 digit sudah dipecah jadi warna + opacity
    // label dibungkus beberapa baris di dalam belah ketupat — cek tiap bagian ter-escape
    for (const part of ['Valid &amp;', '&quot;aman&quot;', '&lt;ya&gt;?']) expect(out.svg).toContain(part)
    expect(out.svg).toContain('Grup &lt;A &amp; B&gt;')
    expect(out.svg).toContain('POST /login &lt;x&gt;')
    expect(out.svg).toContain('<tspan fill="#bb9af7">const</tspan>')
    expect(out.svg).toContain('href="data:image/png;base64,AAAA"')
    expect(out.svg).toContain('JAVASCRIPT'.replace('JAVA', 'TYPE')) // badge bahasa
    for (const s of ['User', 'cek &amp; validasi', 'Klien', '[ok]', '[gagal]', 'Login']) expect(out.svg).toContain(s)
    expect(out.nodeCount).toBe(nodes.length)
  })

  it('label panjang dibungkus beberapa baris di dalam shape', () => {
    const { nodes } = everyKind()
    const out = buildSvg({ nodes: [nodes[2]], edges: [] })!
    expect(out.svg.match(/<text /g)!.length).toBeGreaterThan(1)
  })

  it('urutan lapisan: frame → garis → node → label panah', () => {
    const { nodes, edges } = everyKind()
    const s = buildSvg({ nodes, edges })!.svg
    const iFrame = s.indexOf('Grup &lt;'), iEdges = s.indexOf('id="edges"'), iNode = s.indexOf('Valid &amp;'), iLabels = s.indexOf('id="edge-labels"')
    expect(iFrame).toBeLessThan(iEdges)
    expect(iEdges).toBeLessThan(iNode)
    expect(iNode).toBeLessThan(iLabels)
  })

  it('rute dari router dipakai apa adanya, dengan kepala panah di ujungnya', () => {
    const nodes = [shape('a', 0, 0), shape('b', 0, 300)]
    const route: Route = { points: [{ x: 85, y: 110 }, { x: 85, y: 300 }], path: 'M85 110L85 300', label: { x: 85, y: 200 }, sourceSide: 'bottom', targetSide: 'top', routed: true }
    const s = buildSvg({ nodes, edges: [edge('a', 'b')], routes: new Map([['a-b', route]]) })!.svg
    expect(s).toContain('d="M85 110L85 300"')
    expect(s).toContain('M79.5 289L85 300L90.5 289Z') // segitiga mengarah ke bawah
  })

  it('label "Ya"/"Tidak" berwarna seperti di kanvas', () => {
    const { nodes, edges } = everyKind()
    const s = buildSvg({ nodes, edges })!.svg
    expect(s).toContain('fill="#0d1f1a"')
    expect(s).toContain('fill="#241216"')
  })

  it('hanya yang dipilih: node terpilih + isi frame terpilih, panah di antaranya saja', () => {
    const nodes: AppNode[] = [
      { ...makeNode({ kind: 'frame', title: 'F', members: ['a'] }, { x: 0, y: 0 }, 'f'), selected: true },
      shape('a', 20, 50), shape('b', 500, 0, 'b', true), shape('c', 900, 0),
    ]
    expect(exportedNodes(nodes, true).map((n) => n.id)).toEqual(['f', 'a', 'b'])
    const s = buildSvg({ nodes, edges: [edge('a', 'b', 'masuk'), edge('b', 'c', 'keluar')], selectedOnly: true })!.svg
    expect(s).toContain('masuk')
    expect(s).not.toContain('keluar')
    expect(buildSvg({ nodes: nodes.map((n) => ({ ...n, selected: false })), edges: [], selectedOnly: true })).toBeNull()
  })

  it('ukuran = batas isi + padding; latar bisa transparan', () => {
    const out = buildSvg({ nodes: [shape('a', 100, 100)], edges: [], padding: 10, background: null })!
    expect([out.width, out.height]).toEqual([190, 130]) // decision 170×110 + 2×10
    expect(out.svg).toContain('translate(-90 -90)')
    expect(out.svg).not.toContain('fill="#0b0f19"')
  })
})

describe('folder structure export', () => {
  it('renders tree rows, guides and comments as well-formed vector SVG', () => {
    const n = makeNode({ kind: 'tree', title: 'Repo <app>', source: 'app/\n  src/\n    main.ts  # entry & boot\n  README.md' }, { x: 0, y: 0 }, 'tr')
    const out = buildSvg({ nodes: [n], edges: [], measure: approxMeasure })!
    assertWellFormed(out.svg)
    expect(out.svg).toContain('Repo &lt;app&gt;')
    for (const name of ['app', 'src', 'main.ts', 'README.md']) expect(out.svg).toContain(`>${name}</text>`)
    expect(out.svg).toContain('— entry &amp; boot')
    expect(out.svg).toContain('2 folder · 2 file')
  })
})

describe('API contract export', () => {
  it('renders method, url, sections and responses as well-formed SVG', () => {
    const n = makeNode({ kind: 'api', data: { url: '/users/{id}', method: 'GET', body: '' } }, { x: 0, y: 0 }, 'api1')
    const out = buildSvg({ nodes: [n], edges: [], measure: approxMeasure })!
    assertWellFormed(out.svg)
    expect(out.svg).toContain('>GET</text>')
    expect(out.svg).toContain('{id}')
    expect(out.svg).toContain('>201</text>')
    expect(out.svg).toContain('>400</text>')
    expect(out.svg).toContain('HEADERS')
    expect(out.svg).not.toContain('REQUEST BODY')
  })
})
