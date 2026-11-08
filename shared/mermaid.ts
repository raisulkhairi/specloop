/**
 * Parser Mermaid `flowchart` / `graph` → node shape + edge Syntext. Data murni tanpa React,
 * dipakai paste di kanvas, dialog Import dan tool AI `import_mermaid`.
 */
import type { ShapeKind } from './shapeKinds.ts'

export type MermaidKind = 'flowchart' | 'sequence' | 'er'
export type FlowNode = { id: string; shape: ShapeKind; label: string; color?: string }
export type FlowEdge = { source: string; target: string; label?: string; dashed: boolean; arrow: 'end' | 'both' | 'none'; thick: boolean }
/** subgraph → grup: `members` = id node & id grup anak langsung. Edge boleh menunjuk id grup. */
export type FlowGroup = { id: string; title: string; members: string[]; color?: string }
export type Flowchart = { direction: 'TB' | 'LR'; title: string; nodes: FlowNode[]; edges: FlowEdge[]; groups: FlowGroup[]; warnings: string[] }
export type FlowParse = { ok: true; chart: Flowchart } | { ok: false; error: string; line: number }

/** Jenis diagram Mermaid dari baris pertama yang bermakna (lewati komentar & front matter). */
export function detectMermaid(text: string): MermaidKind | null {
  const lines = stripFence(text).split('\n')
  let i = 0
  if (lines[0]?.trim() === '---') { i = 1; while (i < lines.length && lines[i].trim() !== '---') i++; i++ }
  for (; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l || l.startsWith('%%')) continue
    if (/^(flowchart|graph)\b/i.test(l)) return 'flowchart'
    if (/^sequenceDiagram\b/i.test(l)) return 'sequence'
    if (/^erDiagram\b/i.test(l)) return 'er'
    return null
  }
  return null
}

/** Buang pagar markdown ```mermaid … ``` bila teks disalin dari README. */
export function stripFence(text: string): string {
  const m = text.trim().match(/^```(?:mermaid)?\s*\n([\s\S]*?)\n?```$/i)
  return m ? m[1] : text
}

// ---------------------------------------------------------------- bentuk node

/** Kurung pembuka → [penutup, shape]. Urutan: yang terpanjang dulu. */
const BRACKETS: [string, string[], ShapeKind][] = [
  ['(((', [')))'], 'connector'],
  ['((', ['))'], 'connector'],
  ['([', ['])'], 'terminal'],
  ['[[', [']]'], 'subroutine'],
  ['[(', [')]'], 'database'],
  ['{{', ['}}'], 'preparation'],
  ['[/', ['/]', '\\]'], 'io'],
  ['[\\', ['\\]', '/]'], 'io'],
  ['(', [')'], 'process'],
  ['[', [']'], 'process'],
  ['{', ['}'], 'decision'],
  ['>', [']'], 'display'],
]

/** Nama shape sintaks baru `A@{ shape: … }` → shape Syntext. */
const AT_SHAPES: Record<string, ShapeKind> = {}
const alias = (shape: ShapeKind, names: string) => names.split(' ').forEach((n) => (AT_SHAPES[n] = shape))
alias('process', 'rect proc process rectangle rounded event notch-rect card notched-rectangle div-rect div-proc divided-rectangle divided-process lin-rect lin-proc lined-rectangle lined-process win-pane internal-storage window-pane bolt com-link lightning-bolt')
alias('terminal', 'stadium pill terminal fr-circ framed-circle stop f-circ filled-circle junction')
alias('subroutine', 'subproc subroutine fr-rect framed-rectangle subprocess')
alias('database', 'cyl cylinder db database h-cyl das horizontal-cylinder lin-cyl disk lined-cylinder')
alias('connector', 'circle circ sm-circ small-circle start dbl-circ double-circle')
alias('decision', 'diam diamond decision question')
alias('preparation', 'hex hexagon prepare')
alias('io', 'lean-r lean-right in-out lean-l lean-left out-in')
alias('manual_op', 'trap-b trapezoid-bottom priority trapezoid trap-t trapezoid-top manual inv-trapezoid')
alias('document', 'doc document lin-doc lined-document tag-doc tagged-document')
alias('multidoc', 'docs documents st-doc stacked-document processes procs st-rect stacked-rectangle')
alias('delay', 'delay half-rounded-rectangle')
alias('manual_input', 'sl-rect sloped-rectangle manual-input')
alias('display', 'curv-trap curved-trapezoid display odd flag paper-tape bow-rect bow-tie-rectangle stored-data')
alias('merge', 'flip-tri flipped-triangle manual-file tri triangle extract hourglass collate')
alias('offpage', 'off-page')
alias('annotation', 'text brace comment brace-l brace-r braces')

const cleanLabel = (s: string) =>
  s.trim()
    .replace(/^"([\s\S]*)"$/, '$1')
    .replace(/^`([\s\S]*)`$/, '$1') // markdown string
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/#quot;/g, '"').replace(/#amp;/g, '&').replace(/#lt;/g, '<').replace(/#gt;/g, '>')
    .trim()

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
/** Warna dari deklarasi style Mermaid ("fill:#f9f,stroke:#333") — stroke diutamakan, abaikan hitam/putih/abu. */
function styleColor(css: string): string | undefined {
  const get = (k: string) => css.match(new RegExp(`(?:^|[,;\\s])${k}\\s*:\\s*(#[0-9a-fA-F]{3,6})\\b`))?.[1]
  const neutral = (c: string) => { const h = c.length === 4 ? c.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : c; const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) < 24 }
  for (const c of [get('stroke'), get('fill')]) if (c && HEX.test(c) && !neutral(c)) return c.length === 4 ? c.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : c
  return undefined
}

// ---------------------------------------------------------------- scanner satu pernyataan

const ID_RE = /[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/uy
/** Link dengan teks di tengah: A -- teks --> B, A -. teks .-> B, A == teks ==> B */
const LINK_TEXT_RE = /\s*(<)?(--|==|-\.)\s+(.+?)\s+(-{2,}|={2,}|\.+-)(>|x|o)?(?=\s|[\p{L}\p{N}_"])/uy
/** Link biasa: -->, ---, -.->, -.-, ==>, <-->, --x, --o, ~~~ */
const LINK_RE = /\s*(<|x|o)?(-{2,}|={2,}|-\.+-|~~~)(>|x|o)?(?=\s|[\p{L}\p{N}_|"])/uy
const PIPE_RE = /\s*\|([^|]*)\|/y

type NodeRef = { id: string; shape?: ShapeKind; label?: string; cls?: string; warn?: string }
type Link = { label?: string; dashed: boolean; arrow: FlowEdge['arrow']; thick: boolean; invisible: boolean }

class Scanner {
  pos = 0
  readonly s: string
  constructor(s: string) { this.s = s }
  ws() { while (this.pos < this.s.length && /\s/.test(this.s[this.pos])) this.pos++ }
  done() { this.ws(); return this.pos >= this.s.length }
  sticky(re: RegExp) { re.lastIndex = this.pos; const m = re.exec(this.s); if (m) this.pos = re.lastIndex; return m }

  node(): NodeRef | null {
    this.ws()
    const m = this.sticky(ID_RE)
    if (!m) return null
    const ref: NodeRef = { id: m[0] }
    if (this.s.startsWith('@{', this.pos)) {
      const end = this.s.indexOf('}', this.pos)
      if (end < 0) throw new Error(`"@{" untuk ${ref.id} tidak ditutup`)
      const body = this.s.slice(this.pos + 2, end)
      this.pos = end + 1
      const shape = body.match(/shape\s*:\s*["']?([\w-]+)/)?.[1]
      const label = body.match(/label\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1] ?? body.match(/label\s*:\s*([^,}]+)/)?.[1]
      if (shape) {
        ref.shape = AT_SHAPES[shape.toLowerCase()]
        if (!ref.shape) { ref.shape = 'process'; ref.warn = `shape "${shape}" tidak dikenal → process` }
      }
      if (label !== undefined) ref.label = cleanLabel(label)
    } else {
      for (const [open, closers, shape] of BRACKETS) {
        if (!this.s.startsWith(open, this.pos)) continue
        let p = this.pos + open.length
        let label: string
        if (this.s[p] === '"') {
          const q = this.s.indexOf('"', p + 1)
          if (q < 0) throw new Error(`Tanda kutip label ${ref.id} tidak ditutup`)
          label = this.s.slice(p + 1, q)
          p = q + 1
        } else label = ''
        const hits = closers.map((c) => ({ c, at: this.s.indexOf(c, p) })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at)
        if (!hits.length) throw new Error(`Bentuk ${ref.id}${open}… tidak ditutup dengan ${closers[0]}`)
        if (!label) label = this.s.slice(p, hits[0].at)
        this.pos = hits[0].at + hits[0].c.length
        // [/ … \] dan [\ … /] = trapezoid
        ref.shape = (open === '[/' && hits[0].c === '\\]') || (open === '[\\' && hits[0].c === '/]') ? 'manual_op' : shape
        ref.label = cleanLabel(label)
        break
      }
    }
    if (this.s.startsWith(':::', this.pos)) { const c = this.sticky(/:::([\w-]+)/y); if (c) ref.cls = c[1] }
    return ref
  }

  group(): NodeRef[] | null {
    const first = this.node()
    if (!first) return null
    const out = [first]
    for (;;) {
      const save = this.pos
      this.ws()
      if (this.s[this.pos] !== '&') { this.pos = save; break }
      this.pos++
      const n = this.node()
      if (!n) throw new Error('Node setelah "&" tidak ditemukan')
      out.push(n)
    }
    return out
  }

  link(): Link | null {
    const t = this.sticky(LINK_TEXT_RE)
    if (t) {
      const body = t[2] + t[4]
      return { label: cleanLabel(t[3]), dashed: body.includes('.'), thick: body.includes('='), arrow: t[5] ? (t[1] ? 'both' : 'end') : 'none', invisible: false }
    }
    const m = this.sticky(LINK_RE)
    if (!m) return null
    const head = (h?: string) => h === '>' || h === '<' || h === 'x' || h === 'o'
    const l: Link = {
      dashed: m[2].includes('.'), thick: m[2].startsWith('='), invisible: m[2] === '~~~',
      arrow: head(m[3]) ? (head(m[1]) ? 'both' : 'end') : 'none',
    }
    const p = this.sticky(PIPE_RE)
    if (p) l.label = cleanLabel(p[1]) || undefined
    return l
  }
}

/** Pecah baris menjadi pernyataan di `;` yang tidak berada di dalam kutip/kurung. */
function statements(line: string): string[] {
  const out: string[] = []
  let cur = '', depth = 0, quote = false
  for (const ch of line) {
    if (ch === '"') quote = !quote
    else if (!quote && '([{'.includes(ch)) depth++
    else if (!quote && ')]}'.includes(ch)) depth = Math.max(0, depth - 1)
    if (ch === ';' && !quote && depth === 0) { out.push(cur); cur = ''; continue }
    cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim()).filter(Boolean)
}

// ---------------------------------------------------------------- parse

/**
 * Header subgraph: `id`, `id [Judul]`, `id["Judul"]`, `"Judul"`, atau `Judul dengan spasi`.
 * Tanpa id eksplisit → id dibuat dari urutan (sg1, sg2, …).
 */
function parseSubgraphHeader(rest: string, n: number): { id: string; title: string } {
  const s = rest.trim()
  let m = s.match(/^([^\s[\]"]+)\s*\[\s*(.*?)\s*\]$/)
  if (m) return { id: m[1], title: cleanLabel(m[2]) || m[1] }
  if ((m = s.match(/^"(.*)"$/))) return { id: `sg${n}`, title: cleanLabel(m[1]) }
  if (/^[^\s"]+$/.test(s)) return { id: s, title: s }
  return { id: `sg${n}`, title: cleanLabel(s) || `Grup ${n}` }
}

export function parseMermaidFlowchart(src: string): FlowParse {
  const lines = stripFence(src).split('\n')
  const nodes = new Map<string, FlowNode>()
  const edges: FlowEdge[] = []
  const warnings: string[] = []
  const classColor = new Map<string, string>()
  const nodeClass = new Map<string, string>()
  const nodeStyle = new Map<string, string>()
  const groups = new Map<string, FlowGroup>()
  const open: FlowGroup[] = [] // subgraph yang sedang terbuka (paling dalam di akhir)
  const memberOf = new Map<string, string>() // node → grup pertama yang menyebutnya
  const parentOf = new Map<string, string>() // grup → grup induk
  let direction: Flowchart['direction'] = 'TB'
  let title = ''
  let header = false
  let i = 0

  // front matter --- title: … ---
  if (lines[0]?.trim() === '---') {
    for (i = 1; i < lines.length && lines[i].trim() !== '---'; i++) {
      const t = lines[i].match(/^\s*title\s*:\s*(.+)$/)
      if (t) title = t[1].trim().replace(/^["']|["']$/g, '')
    }
    i++
  }

  const touch = (ref: NodeRef) => {
    if (ref.warn && !warnings.includes(ref.warn)) warnings.push(ref.warn)
    if (ref.cls) nodeClass.set(ref.id, ref.cls)
    const prev = nodes.get(ref.id)
    if (prev) { if (ref.shape) prev.shape = ref.shape; if (ref.label !== undefined) prev.label = ref.label }
    if (!prev) nodes.set(ref.id, { id: ref.id, shape: ref.shape ?? 'process', label: ref.label ?? ref.id })
    // node yang disebut di dalam subgraph menjadi anggota subgraph pertama yang menyebutnya (seperti Mermaid)
    const g = open.at(-1)
    if (g && !memberOf.has(ref.id) && !groups.has(ref.id)) { memberOf.set(ref.id, g.id); g.members.push(ref.id) }
  }

  for (; i < lines.length; i++) {
    const no = i + 1
    for (const st of statements(lines[i].replace(/%%.*$/, ''))) {
      let m: RegExpMatchArray | null
      if (!header) {
        if (!(m = st.match(/^(flowchart|graph)\b\s*(\w+)?/i))) return { ok: false, error: 'Diagram harus diawali "flowchart TD" atau "graph LR"', line: no }
        const d = (m[2] ?? 'TB').toUpperCase()
        if (!['TB', 'TD', 'BT', 'LR', 'RL'].includes(d)) return { ok: false, error: `Arah "${m[2]}" tidak dikenal (TB, TD, BT, LR, RL)`, line: no }
        direction = d === 'LR' || d === 'RL' ? 'LR' : 'TB'
        if (d === 'BT' || d === 'RL') warnings.push(`Arah ${d} diganti ${direction} (urutan terbalik tidak didukung)`)
        header = true
        continue
      }
      if ((m = st.match(/^subgraph\b\s*(.*)$/i))) {
        const h = parseSubgraphHeader(m[1], groups.size + 1)
        if (groups.has(h.id)) return { ok: false, error: `Subgraph "${h.id}" sudah ada`, line: no }
        const g: FlowGroup = { ...h, members: [] }
        const parent = open.at(-1)
        if (parent) { parent.members.push(g.id); parentOf.set(g.id, parent.id) }
        groups.set(g.id, g)
        open.push(g)
        continue
      }
      if (/^end$/i.test(st)) {
        if (!open.pop()) return { ok: false, error: '"end" tanpa "subgraph"', line: no }
        continue
      }
      if ((m = st.match(/^classDef\s+([\w-]+(?:\s*,\s*[\w-]+)*)\s+(.+)$/i))) {
        const c = styleColor(m[2])
        if (c) for (const name of m[1].split(/\s*,\s*/)) classColor.set(name, c)
        continue
      }
      if ((m = st.match(/^class\s+(.+?)\s+([\w-]+)$/i))) { for (const id of m[1].split(/\s*,\s*/)) nodeClass.set(id, m[2]); continue }
      if ((m = st.match(/^style\s+([^\s]+)\s+(.+)$/i))) { nodeStyle.set(m[1], m[2]); continue }
      // pernyataan yang tidak berpengaruh pada bentuk (pola ketat supaya node bernama "direction"/"click" tetap terbaca)
      if (/^(direction\s+(TB|TD|BT|LR|RL)$|linkStyle\s|click\s|accTitle\s*:|accDescr\s*[:{])/i.test(st)) continue

      // pernyataan node/edge: grup (link grup)*
      const sc = new Scanner(st)
      try {
        let left = sc.group()
        if (!left) return { ok: false, error: `Pernyataan tidak dikenali: "${st}"`, line: no }
        left.forEach(touch)
        while (!sc.done()) {
          const link = sc.link()
          if (!link) return { ok: false, error: `Panah tidak dikenali di "${st.slice(sc.pos).trim()}"`, line: no }
          const right = sc.group()
          if (!right) return { ok: false, error: `Node tujuan setelah panah tidak ditemukan: "${st}"`, line: no }
          right.forEach(touch)
          if (!link.invisible)
            for (const a of left) for (const b of right)
              edges.push({ source: a.id, target: b.id, ...(link.label ? { label: link.label } : {}), dashed: link.dashed, arrow: link.arrow, thick: link.thick })
          left = right
        }
      } catch (e) {
        return { ok: false, error: (e as Error).message, line: no }
      }
    }
  }
  if (!header) return { ok: false, error: 'Diagram kosong', line: 1 }
  if (open.length) return { ok: false, error: `Subgraph "${open.at(-1)!.id}" belum ditutup dengan "end"`, line: lines.length }

  // id subgraph yang dipakai sebagai ujung panah menunjuk grupnya, bukan node baru
  for (const g of groups.keys()) nodes.delete(g)
  // grup hanya boleh jadi anggota induk aslinya (bukan grup tempat id-nya kebetulan disebut di panah)
  for (const x of groups.values()) x.members = [...new Set(x.members.filter((m) => !groups.has(m) || parentOf.get(m) === x.id))]
  for (const g of groups.values()) {
    const c = nodeStyle.has(g.id) ? styleColor(nodeStyle.get(g.id)!) : undefined
    if (c) g.color = c
  }
  for (const n of nodes.values()) {
    const c = (nodeStyle.has(n.id) ? styleColor(nodeStyle.get(n.id)!) : undefined) ?? classColor.get(nodeClass.get(n.id) ?? '')
    if (c) n.color = c
  }
  if (!nodes.size) return { ok: false, error: 'Tidak ada node', line: lines.length }
  return { ok: true, chart: { direction, title, nodes: [...nodes.values()], edges, groups: [...groups.values()], warnings } }
}

export const MERMAID_FLOWCHART_HINT = `Mermaid flowchart syntax: first line "flowchart TD" (or LR). Nodes: id[Process] id([Start/End]) id{Decision?} id[/Input or output/] id[(Database)] id[[Subroutine]] id{{Preparation}} id((Connector)) id>Display]; v11 form id@{ shape: doc, label: "Report" } (doc, docs, delay, sl-rect, cyl, diam, hex, lean-r, trap-t, curv-trap, flip-tri, text …). Edges: A --> B, A -->|Ya| B, A -- Ya --> B, A -.-> B (dashed), A ==> B, A --- B (no arrowhead), A <--> B, chains A --> B --> C and A & B --> C. Labels with special characters go in quotes: A["Total (Rp)"]. Optional: classDef ok stroke:#10b981 + A:::ok or class A,B ok; style A stroke:#ef4444. subgraph id [Title] … end groups nodes into a frame (can nest); an edge may point at a subgraph id.`
