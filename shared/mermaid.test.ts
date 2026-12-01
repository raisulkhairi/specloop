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
    ['%% comment\n\nsequenceDiagram\nA->>B: x', 'sequence'],
    ['---\ntitle: X\n---\nflowchart LR\nA-->B', 'flowchart'],
    ['```mermaid\nflowchart TD\nA-->B\n```', 'flowchart'],
    ['classDiagram\nA <|-- B', null],
    ['hello world', null],
    ['', null],
  ])('%j → %s', (src, kind) => expect(detectMermaid(src)).toBe(kind))

  it('strips the markdown fence', () => {
    expect(stripFence('```mermaid\nflowchart TD\n  A-->B\n```')).toBe('flowchart TD\n  A-->B')
    expect(stripFence('flowchart TD')).toBe('flowchart TD')
  })
})

describe('direction', () => {
  it.each([['TD', 'TB'], ['TB', 'TB'], ['LR', 'LR'], ['RL', 'LR'], ['BT', 'TB']])('%s → %s', (d, out) => {
    expect(parse(`flowchart ${d}\nA-->B`).direction).toBe(out)
  })
  it('RL/BT emit a warning', () => {
    expect(parse('graph RL\nA-->B').warnings.join()).toMatch(/RL/)
  })
  it('no direction = TB', () => expect(parse('graph\nA-->B').direction).toBe('TB'))
})

describe('node shapes', () => {
  it('classic brackets', () => {
    const c = parse(`flowchart TD
      a[Process] --> b(Rounded) --> c([Start]) --> d[[Sub]] --> e[(DB)] --> f((Point))
      f --> g(((Double))) --> h{Condition?} --> i{{Prepare}} --> j[/Input/] --> k[\\Output\\]
      k --> l[/Trapezoid\\] --> m[\\Inverted/] --> n>Flag] --> o`)
    expect(shapes(c)).toEqual({
      a: 'process', b: 'process', c: 'terminal', d: 'subroutine', e: 'database', f: 'connector',
      g: 'connector', h: 'decision', i: 'preparation', j: 'io', k: 'io', l: 'manual_op', m: 'manual_op', n: 'display', o: 'process',
    })
    expect(labels(c)).toMatchObject({ a: 'Process', h: 'Condition?', j: 'Input', o: 'o' })
  })

  it('@{ shape } v11 syntax', () => {
    const c = parse(`flowchart LR
      A@{ shape: doc, label: "Report" } --> B@{ shape: cyl, label: "DB" }
      B --> C@{ shape: delay } --> D@{ shape: sl-rect, label: Fill form } --> E@{ shape: weird }`)
    expect(shapes(c)).toEqual({ A: 'document', B: 'database', C: 'delay', D: 'manual_input', E: 'process' })
    expect(labels(c)).toMatchObject({ A: 'Report', D: 'Fill form', C: 'C' })
    expect(c.warnings.join()).toMatch(/weird/)
  })

  it('quoted labels, <br>, entities, and markdown strings', () => {
    const c = parse('flowchart TD\nA["Total (Rp) [net]"] --> B["Line 1<br/>Line 2"]\nB --> C["#quot;quoted#quot;"] --> D["`**bold**`"]')
    expect(labels(c)).toEqual({ A: 'Total (Rp) [net]', B: 'Line 1\nLine 2', C: '"quoted"', D: '**bold**' })
  })

  it('a later definition updates the node; a reference without brackets does not overwrite it', () => {
    const c = parse('flowchart TD\nA --> B\nA[Start]\nB{Check} --> A')
    expect(c.nodes).toMatchObject([{ id: 'A', label: 'Start', shape: 'process' }, { id: 'B', label: 'Check', shape: 'decision' }])
  })

  it('ids with dots, hyphens, and non-ASCII letters', () => {
    expect(c(parse('flowchart TD\nstep-1 --> step.2 --> next_é'))).toEqual(['step-1', 'step.2', 'next_é'])
    function c(x: Flowchart) { return x.nodes.map((n) => n.id) }
  })
})

describe('arrows', () => {
  it('arrow types and styles', () => {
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
    ]) // ~~~ (invisible) produces no arrow, but K still becomes a node
    expect(c.nodes.map((n) => n.id)).toContain('K')
  })

  it('labels with pipes and with text in the middle', () => {
    const c = parse(`flowchart TD
      A -->|Yes| B
      A -- No --> C
      C -. retry .-> A
      B == "ok (200)" ==> D
      D -->|"multi<br>line"| E`)
    expect(edges(c)).toEqual(['A>B:Yes', 'A>C:No', 'C>A:retry', 'B>D:ok (200)', 'D>E:multi\nline'])
    expect(c.edges[2].dashed).toBe(true)
    expect(c.edges[3].thick).toBe(true)
  })

  it('chains, & and no spaces', () => {
    expect(edges(parse('flowchart TD\nA-->B-->|x|C'))).toEqual(['A>B', 'B>C:x'])
    expect(edges(parse('flowchart TD\nA & B --> C & D'))).toEqual(['A>C', 'A>D', 'B>C', 'B>D'])
    expect(edges(parse('flowchart TD\nA[Start]-->B{Ok?}-- yes -->C'))).toEqual(['A>B', 'B>C:yes'])
  })

  it('multiple statements separated by semicolons', () => {
    expect(edges(parse('graph TD; A-->B; B-->C;'))).toEqual(['A>B', 'B>C'])
    // a semicolon inside a label does not split
    expect(labels(parse('graph TD; A["a; b"]-->B'))).toMatchObject({ A: 'a; b' })
  })
})

describe('colors, subgraph, front matter, comments', () => {
  it('classDef, :::, class and style → color (stroke takes precedence, neutral is ignored)', () => {
    const c = parse(`flowchart TD
      classDef ok fill:#d1fae5,stroke:#10b981
      classDef gray fill:#eee,stroke:#333
      A:::ok --> B --> C --> D
      class B gray
      class C ok
      style D fill:#f9f,stroke:#333,stroke-width:4px`)
    expect(Object.fromEntries(c.nodes.map((n) => [n.id, n.color]))).toEqual({ A: '#10b981', B: undefined, C: '#10b981', D: '#ff99ff' })
  })

  it('subgraph becomes a group: title, members, nesting, and arrows to a subgraph', () => {
    const c = parse(`flowchart LR
      subgraph one [One]
        direction TB
        A --> B
        subgraph inner["Inner (x)"]
          D
        end
      end
      subgraph Two
        C
      end
      subgraph Group of three
        E
      end
      B --> C
      one --> C
      style Two stroke:#10b981`)
    expect(c.nodes.map((n) => n.id)).toEqual(['A', 'B', 'D', 'C', 'E'])
    expect(edges(c)).toEqual(['A>B', 'B>C', 'one>C'])
    expect(c.groups).toEqual([
      { id: 'one', title: 'One', members: ['A', 'B', 'inner'] },
      { id: 'inner', title: 'Inner (x)', members: ['D'] },
      { id: 'Two', title: 'Two', members: ['C'], color: '#10b981' },
      { id: 'sg4', title: 'Group of three', members: ['E'] },
    ])
  })

  it('a node first mentioned outside still joins the subgraph that mentions it', () => {
    const c = parse('flowchart TD\nA --> B\nsubgraph S\n  B\nend\nsubgraph T\n  B\nend')
    expect(c.groups.map((g) => [g.id, g.members])).toEqual([['S', ['B']], ['T', []]])
  })

  it('an arrow to a subgraph declared later does not create a node', () => {
    const c = parse('flowchart TD\nsubgraph P\n  X --> later\nend\nsubgraph later\n  Y\nend')
    expect(c.nodes.map((n) => n.id)).toEqual(['X', 'Y'])
    expect(c.groups.find((g) => g.id === 'P')!.members).toEqual(['X'])
    expect(edges(c)).toEqual(['X>later'])
  })

  it('duplicate subgraph id is rejected', () => {
    const r = parseMermaidFlowchart('flowchart TD\nsubgraph S\nA\nend\nsubgraph S\nB\nend')
    expect(r.ok).toBe(false)
  })

  it('front matter title, comments, linkStyle & click are ignored', () => {
    const c = parse('---\ntitle: Login flow\n---\nflowchart TD\n%% note\nA --> B %% tail\nlinkStyle 0 stroke:#f00\nclick A "https://x"')
    expect(c.title).toBe('Login flow')
    expect(edges(c)).toEqual(['A>B'])
  })

  it('nodes named like keywords are still parsed', () => {
    expect(c(parse('flowchart TD\ntitle[Title] --> click[Click] --> direction'))).toEqual(['title', 'click', 'direction'])
    function c(x: Flowchart) { return x.nodes.map((n) => n.id) }
  })
})

describe('errors with line numbers', () => {
  it.each([
    ['A-->B', 1, /must start with/],
    ['flowchart XY\nA-->B', 1, /direction/i],
    ['flowchart TD\nA[not closed --> B', 2, /not closed/],
    ['flowchart TD\nA["quote --> B', 2, /quote/],
    ['flowchart TD\nA --> ', 2, /Target node|arrow/i],
    ['flowchart TD\nA ?? B', 2, /Unrecognized arrow/],
    ['flowchart TD\nend', 2, /without "subgraph"/],
    ['flowchart TD\nsubgraph S\nA-->B', 3, /"S" is not closed/],
    ['flowchart TD\nA & --> B', 2, /"&"/],
    ['flowchart TD', 1, /No nodes/],
  ])('%j', (src, line, msg) => {
    const r = parseMermaidFlowchart(src)
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.line).toBe(line); expect(r.error).toMatch(msg) }
  })
})
