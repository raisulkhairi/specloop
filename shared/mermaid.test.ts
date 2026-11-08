import { describe, expect, it } from 'vitest'
import { detectMermaid, parseMermaidFlowchart, stripFence, type Flowchart } from './mermaid.ts'

const parse = (src: string): Flowchart => {
  const r = parseMermaidFlowchart(src)
  if (!r.ok) throw new Error(`line ${r.line}: ${r.error}`)
  return r.chart
}
const shapes = (c: Flowchart) => Object.fromEntries(c.nodes.map((n) => [n.id, n.shape]))
const labels = (c: Flowchart) => Object.fromEntries(c.nodes.map((n) => [n.id, n.label]))
const edges = (c: Flowchart) => c.edges.map((e) => `${e.source}>${e.target}${e.label ? `:${e.label}` : ''}`)

describe('detectMermaid & stripFence', () => {
  it.each([
    ['flowchart TD\nA-->B', 'flowchart'],
    ['graph LR\nA-->B', 'flowchart'],
    ['%% komentar\n\nsequenceDiagram\nA->>B: x', 'sequence'],
    ['---\ntitle: X\n---\nflowchart LR\nA-->B', 'flowchart'],
    ['```mermaid\nflowchart TD\nA-->B\n```', 'flowchart'],
    ['classDiagram\nA <|-- B', null],
    ['halo dunia', null],
    ['', null],
  ])('%j → %s', (src, kind) => expect(detectMermaid(src)).toBe(kind))

  it('membuang pagar markdown', () => {
    expect(stripFence('```mermaid\nflowchart TD\n  A-->B\n```')).toBe('flowchart TD\n  A-->B')
    expect(stripFence('flowchart TD')).toBe('flowchart TD')
  })
})

describe('arah', () => {
  it.each([['TD', 'TB'], ['TB', 'TB'], ['LR', 'LR'], ['RL', 'LR'], ['BT', 'TB']])('%s → %s', (d, out) => {
    expect(parse(`flowchart ${d}\nA-->B`).direction).toBe(out)
  })
  it('RL/BT memberi peringatan', () => {
    expect(parse('graph RL\nA-->B').warnings.join()).toMatch(/RL/)
  })
  it('tanpa arah = TB', () => expect(parse('graph\nA-->B').direction).toBe('TB'))
})

describe('bentuk node', () => {
  it('kurung klasik', () => {
    const c = parse(`flowchart TD
      a[Proses] --> b(Rounded) --> c([Mulai]) --> d[[Sub]] --> e[(DB)] --> f((Titik))
      f --> g(((Ganda))) --> h{Kondisi?} --> i{{Siapkan}} --> j[/Input/] --> k[\\Output\\]
      k --> l[/Trapesium\\] --> m[\\Terbalik/] --> n>Bendera] --> o`)
    expect(shapes(c)).toEqual({
      a: 'process', b: 'process', c: 'terminal', d: 'subroutine', e: 'database', f: 'connector',
      g: 'connector', h: 'decision', i: 'preparation', j: 'io', k: 'io', l: 'manual_op', m: 'manual_op', n: 'display', o: 'process',
    })
    expect(labels(c)).toMatchObject({ a: 'Proses', h: 'Kondisi?', j: 'Input', o: 'o' })
  })

  it('sintaks @{ shape } v11', () => {
    const c = parse(`flowchart LR
      A@{ shape: doc, label: "Laporan" } --> B@{ shape: cyl, label: "DB" }
      B --> C@{ shape: delay } --> D@{ shape: sl-rect, label: Isi form } --> E@{ shape: aneh }`)
    expect(shapes(c)).toEqual({ A: 'document', B: 'database', C: 'delay', D: 'manual_input', E: 'process' })
    expect(labels(c)).toMatchObject({ A: 'Laporan', D: 'Isi form', C: 'C' })
    expect(c.warnings.join()).toMatch(/aneh/)
  })

  it('label berkutip, <br>, entity, dan markdown string', () => {
    const c = parse('flowchart TD\nA["Total (Rp) [net]"] --> B["Baris 1<br/>Baris 2"]\nB --> C["#quot;kutip#quot;"] --> D["`**tebal**`"]')
    expect(labels(c)).toEqual({ A: 'Total (Rp) [net]', B: 'Baris 1\nBaris 2', C: '"kutip"', D: '**tebal**' })
  })

  it('definisi berikutnya memperbarui node; referensi tanpa kurung tidak menimpa', () => {
    const c = parse('flowchart TD\nA --> B\nA[Mulai]\nB{Cek} --> A')
    expect(c.nodes).toMatchObject([{ id: 'A', label: 'Mulai', shape: 'process' }, { id: 'B', label: 'Cek', shape: 'decision' }])
  })

  it('id dengan titik, tanda hubung, dan huruf non-ASCII', () => {
    expect(c(parse('flowchart TD\nstep-1 --> step.2 --> lanjut_é'))).toEqual(['step-1', 'step.2', 'lanjut_é'])
    function c(x: Flowchart) { return x.nodes.map((n) => n.id) }
  })
})

describe('panah', () => {
  it('jenis panah dan gaya', () => {
    const c = parse(`flowchart LR
      A --> B
      B --- C
      C -.-> D
      D -.- E
      E ==> F
      F <--> G
      G --x H
      H --o I
      I ---> J
      J ~~~ K`)
    expect(c.edges.map((e) => [e.source + e.target, e.dashed, e.arrow, e.thick])).toEqual([
      ['AB', false, 'end', false],
      ['BC', false, 'none', false],
      ['CD', true, 'end', false],
      ['DE', true, 'none', false],
      ['EF', false, 'end', true],
      ['FG', false, 'both', false],
      ['GH', false, 'end', false],
      ['HI', false, 'end', false],
      ['IJ', false, 'end', false],
    ]) // ~~~ (tak terlihat) tidak menghasilkan panah, tapi K tetap jadi node
    expect(c.nodes.map((n) => n.id)).toContain('K')
  })

  it('label dengan pipa dan dengan teks di tengah', () => {
    const c = parse(`flowchart TD
      A -->|Ya| B
      A -- Tidak --> C
      C -. coba lagi .-> A
      B == "ok (200)" ==> D
      D -->|"multi<br>baris"| E`)
    expect(edges(c)).toEqual(['A>B:Ya', 'A>C:Tidak', 'C>A:coba lagi', 'B>D:ok (200)', 'D>E:multi\nbaris'])
    expect(c.edges[2].dashed).toBe(true)
    expect(c.edges[3].thick).toBe(true)
  })

  it('rantai, & dan tanpa spasi', () => {
    expect(edges(parse('flowchart TD\nA-->B-->|x|C'))).toEqual(['A>B', 'B>C:x'])
    expect(edges(parse('flowchart TD\nA & B --> C & D'))).toEqual(['A>C', 'A>D', 'B>C', 'B>D'])
    expect(edges(parse('flowchart TD\nA[Mulai]-->B{Ok?}-- ya -->C'))).toEqual(['A>B', 'B>C:ya'])
  })

  it('beberapa pernyataan dipisah titik koma', () => {
    expect(edges(parse('graph TD; A-->B; B-->C;'))).toEqual(['A>B', 'B>C'])
    // titik koma di dalam label tidak memecah
    expect(labels(parse('graph TD; A["a; b"]-->B'))).toMatchObject({ A: 'a; b' })
  })
})

describe('warna, subgraph, front matter, komentar', () => {
  it('classDef, :::, class dan style → warna (stroke diutamakan, netral diabaikan)', () => {
    const c = parse(`flowchart TD
      classDef ok fill:#d1fae5,stroke:#10b981
      classDef abu fill:#eee,stroke:#333
      A:::ok --> B --> C --> D
      class B abu
      class C ok
      style D fill:#f9f,stroke:#333,stroke-width:4px`)
    expect(Object.fromEntries(c.nodes.map((n) => [n.id, n.color]))).toEqual({ A: '#10b981', B: undefined, C: '#10b981', D: '#ff99ff' })
  })

  it('subgraph menjadi grup: judul, anggota, bersarang, dan panah ke subgraph', () => {
    const c = parse(`flowchart LR
      subgraph one [Satu]
        direction TB
        A --> B
        subgraph inner["Dalam (x)"]
          D
        end
      end
      subgraph Dua
        C
      end
      subgraph Grup tiga kata
        E
      end
      B --> C
      one --> C
      style Dua stroke:#10b981`)
    expect(c.nodes.map((n) => n.id)).toEqual(['A', 'B', 'D', 'C', 'E'])
    expect(edges(c)).toEqual(['A>B', 'B>C', 'one>C'])
    expect(c.groups).toEqual([
      { id: 'one', title: 'Satu', members: ['A', 'B', 'inner'] },
      { id: 'inner', title: 'Dalam (x)', members: ['D'] },
      { id: 'Dua', title: 'Dua', members: ['C'], color: '#10b981' },
      { id: 'sg4', title: 'Grup tiga kata', members: ['E'] },
    ])
  })

  it('node yang lebih dulu disebut di luar tetap masuk subgraph yang menyebutnya', () => {
    const c = parse('flowchart TD\nA --> B\nsubgraph S\n  B\nend\nsubgraph T\n  B\nend')
    expect(c.groups.map((g) => [g.id, g.members])).toEqual([['S', ['B']], ['T', []]])
  })

  it('panah ke subgraph yang dideklarasikan belakangan tidak membuat node', () => {
    const c = parse('flowchart TD\nsubgraph P\n  X --> later\nend\nsubgraph later\n  Y\nend')
    expect(c.nodes.map((n) => n.id)).toEqual(['X', 'Y'])
    expect(c.groups.find((g) => g.id === 'P')!.members).toEqual(['X'])
    expect(edges(c)).toEqual(['X>later'])
  })

  it('id subgraph ganda ditolak', () => {
    const r = parseMermaidFlowchart('flowchart TD\nsubgraph S\nA\nend\nsubgraph S\nB\nend')
    expect(r.ok).toBe(false)
  })

  it('front matter title, komentar, linkStyle & click diabaikan', () => {
    const c = parse('---\ntitle: Alur Login\n---\nflowchart TD\n%% catatan\nA --> B %% ekor\nlinkStyle 0 stroke:#f00\nclick A "https://x"')
    expect(c.title).toBe('Alur Login')
    expect(edges(c)).toEqual(['A>B'])
  })

  it('node bernama mirip kata kunci tetap terbaca', () => {
    expect(c(parse('flowchart TD\ntitle[Judul] --> click[Klik] --> direction'))).toEqual(['title', 'click', 'direction'])
    function c(x: Flowchart) { return x.nodes.map((n) => n.id) }
  })
})

describe('error bernomor baris', () => {
  it.each([
    ['A-->B', 1, /harus diawali/],
    ['flowchart XY\nA-->B', 1, /Arah/],
    ['flowchart TD\nA[tidak ditutup --> B', 2, /tidak ditutup/],
    ['flowchart TD\nA["kutip --> B', 2, /kutip/],
    ['flowchart TD\nA --> ', 2, /Node tujuan|Panah/],
    ['flowchart TD\nA ?? B', 2, /Panah tidak dikenali/],
    ['flowchart TD\nend', 2, /tanpa "subgraph"/],
    ['flowchart TD\nsubgraph S\nA-->B', 3, /"S" belum ditutup/],
    ['flowchart TD\nA & --> B', 2, /"&"/],
    ['flowchart TD', 1, /Tidak ada node/],
  ])('%j', (src, line, msg) => {
    const r = parseMermaidFlowchart(src)
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.line).toBe(line); expect(r.error).toMatch(msg) }
  })
})
