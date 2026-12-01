/**
 * ERD — table & relation model, SQL parser (CREATE TABLE / ALTER TABLE … FOREIGN KEY), Mermaid
 * `erDiagram` parser, and SQL DDL serializer. Pure (no React) so it can be used by the UI and export.
 */
export type Column = {
  id: string
  name: string
  type: string
  pk?: boolean
  fk?: boolean
  unique?: boolean
  /** may be NULL (shown as "?") */
  nullable?: boolean
  note?: string
}
export type TableData = { name: string; color: string; columns: Column[] }
/** cardinality source end – target end, e.g. 'n-1' = many source rows → one target row */
export const CARDINALITIES = ['1-1', '1-n', 'n-1', 'n-n'] as const
export type Cardinality = (typeof CARDINALITIES)[number]

export type ErdTable = { name: string; columns: Column[] }
export type ErdRelation = { from: string; fromColumn?: string; to: string; toColumn?: string; card: Cardinality; label?: string; optional?: boolean }
export type ErdParse = { ok: true; tables: ErdTable[]; relations: ErdRelation[]; warnings: string[] } | { ok: false; error: string; line: number }

export const TABLE = { HEAD: 38, ROW: 28, PAD_B: 6, MIN_W: 220, MAX_W: 420 }
export const DEFAULT_TABLE_COLOR = '#06b6d4'

export const cid = () => `c${Math.random().toString(36).slice(2, 8)}`

/** Table node size: height from the column count, width from the longest text (or the given width). */
export function tableSize(d: Pick<TableData, 'name' | 'columns'>, width?: number) {
  const est = Math.max(d.name.length * 8.4 + 70, ...d.columns.map((c) => c.name.length * 7.2 + c.type.length * 6.7 + 96))
  return {
    width: Math.round(width ?? Math.min(TABLE.MAX_W, Math.max(TABLE.MIN_W, est))),
    height: TABLE.HEAD + Math.max(1, d.columns.length) * TABLE.ROW + TABLE.PAD_B,
  }
}
/** Vertical center of a column row (relative to the node top) — attachment point for relation lines. */
export const rowCenter = (index: number) => TABLE.HEAD + index * TABLE.ROW + TABLE.ROW / 2

export const isManyEnd = (card: Cardinality, end: 'source' | 'target') => card[end === 'source' ? 0 : 2] === 'n'
export const flipCard = (card: Cardinality): Cardinality => `${card[2]}-${card[0]}` as Cardinality

// ---------------------------------------------------------------- text utilities

const unquote = (s: string) => s.trim().replace(/^[`"[]|[`"\]]$/g, '')
/** name without schema & quotes: public."Orders" → Orders */
const ident = (s: string) => unquote(s.trim().match(/("[^"]+"|`[^`]+`|\[[^\]]+\]|[\w$]+)\s*$/)?.[1] ?? s.trim())

/** Split on top-level separators (outside parentheses & quotes). */
function splitTop(s: string, sep: string): { text: string; offset: number }[] {
  const out: { text: string; offset: number }[] = []
  let depth = 0, q: string | null = null, start = 0
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === q) q = null; continue }
    if (ch === '"' || ch === "'" || ch === '`') q = ch
    else if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === sep && depth === 0) { out.push({ text: s.slice(start, i), offset: start }); start = i + 1 }
  }
  out.push({ text: s.slice(start), offset: start })
  return out
}
const lineAt = (src: string, offset: number) => src.slice(0, offset).split('\n').length

/** Replace SQL comments with spaces (positions & line numbers are preserved). */
function stripSqlComments(s: string): string {
  let out = '', i = 0, q: string | null = null
  while (i < s.length) {
    const ch = s[i]
    if (q) { out += ch; if (ch === q) q = null; i++; continue }
    if (ch === "'" || ch === '"' || ch === '`') { q = ch; out += ch; i++; continue }
    if (ch === '-' && s[i + 1] === '-') { while (i < s.length && s[i] !== '\n') { out += ' '; i++ } continue }
    if (ch === '/' && s[i + 1] === '*') { while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) { out += s[i] === '\n' ? '\n' : ' '; i++ } out += '  '; i += 2; continue }
    out += ch; i++
  }
  return out
}

// ---------------------------------------------------------------- SQL

export const looksLikeSql = (text: string) => /\bcreate\s+table\b/i.test(text)

const STOP = /^(not|null|primary|unique|default|references|check|constraint|auto_increment|autoincrement|generated|collate|comment|identity|on|as)$/i
const NAME = String.raw`(?:"[^"]+"|\x60[^\x60]+\x60|\[[^\]]+\]|[\w$]+)(?:\s*\.\s*(?:"[^"]+"|\x60[^\x60]+\x60|\[[^\]]+\]|[\w$]+))*`
const cols = (s: string) => s.split(',').map((c) => ident(c)).filter(Boolean)

export function parseSql(src: string): ErdParse {
  const clean = stripSqlComments(src)
  const tables: ErdTable[] = []
  const relations: ErdRelation[] = []
  const warnings: string[] = []
  const pending: { table: string; column: string; to: string; toColumn?: string }[] = []
  for (const st of splitTop(clean, ';')) {
    const text = st.text.trim()
    if (!text) continue
    const line = lineAt(clean, st.offset + st.text.indexOf(text))
    let m = text.match(new RegExp(String.raw`^create\s+(?:(?:temporary|temp|unlogged)\s+)?table\s+(?:if\s+not\s+exists\s+)?(${NAME})\s*\(([\s\S]*)\)[^)]*$`, 'i'))
    if (m) {
      const name = ident(m[1])
      if (tables.some((t) => t.name === name)) return { ok: false, error: `Table "${name}" is defined twice`, line }
      const table: ErdTable = { name, columns: [] }
      const pk: string[] = []
      const uniq: string[][] = []
      for (const part of splitTop(m[2], ',')) {
        const def = part.text.trim().replace(/\s+/g, ' ')
        if (!def) continue
        const body = def.replace(/^constraint\s+\S+\s+/i, '')
        let c: RegExpMatchArray | null
        if ((c = body.match(/^primary\s+key\s*\(([^)]*)\)/i))) { pk.push(...cols(c[1])); continue }
        if ((c = body.match(/^unique(?:\s+(?:key|index))?(?:\s+[\w$`"]+)?\s*\(([^)]*)\)/i))) { uniq.push(cols(c[1])); continue }
        if ((c = body.match(new RegExp(String.raw`^foreign\s+key\s*\(([^)]*)\)\s*references\s+(${NAME})\s*(?:\(([^)]*)\))?`, 'i')))) {
          const from = cols(c[1]), to = c[3] ? cols(c[3]) : []
          from.forEach((col, i) => pending.push({ table: name, column: col, to: ident(c![2]), toColumn: to[i] }))
          continue
        }
        if (/^(check|key|index|fulltext|spatial|exclude)\b/i.test(body)) continue
        // column: name, type (up to a constraint keyword), then constraints
        const tokens = def.match(/"[^"]*"|`[^`]*`|\[[^\]]*\]|'[^']*'|\([^()]*(?:\([^()]*\)[^()]*)*\)|[^\s(]+(?:\([^()]*\))?/g) ?? []
        const first = tokens[0]
        if (!first) continue
        const colName = unquote(first)
        let k = 1
        const typeParts: string[] = []
        while (k < tokens.length && !STOP.test(tokens[k])) typeParts.push(tokens[k++])
        const rest = tokens.slice(k).join(' ')
        const type = typeParts.join(' ').replace(/\s+\(/g, '(') || 'text'
        const col: Column = { id: cid(), name: colName, type }
        if (/\bprimary\s+key\b/i.test(rest)) col.pk = true
        if (/\bunique\b/i.test(rest)) col.unique = true
        const notNull = /\bnot\s+null\b/i.test(rest) || /^(big|small)?serial\d?$/i.test(type)
        if (!col.pk && !notNull) col.nullable = true
        const ref = rest.match(new RegExp(String.raw`\breferences\s+(${NAME})\s*(?:\(([^)]*)\))?`, 'i'))
        if (ref) pending.push({ table: name, column: colName, to: ident(ref[1]), toColumn: ref[2] ? cols(ref[2])[0] : undefined })
        table.columns.push(col)
      }
      for (const p of pk) { const c = table.columns.find((x) => x.name === p); if (c) { c.pk = true; delete c.nullable } }
      for (const u of uniq) if (u.length === 1) { const c = table.columns.find((x) => x.name === u[0]); if (c) c.unique = true }
      tables.push(table)
      continue
    }
    m = text.match(new RegExp(String.raw`^alter\s+table\s+(?:only\s+)?(?:if\s+exists\s+)?(${NAME})\s+add\s+(?:constraint\s+\S+\s+)?foreign\s+key\s*\(([^)]*)\)\s*references\s+(${NAME})\s*(?:\(([^)]*)\))?`, 'i'))
    if (m) {
      const from = cols(m[2]), to = m[4] ? cols(m[4]) : []
      from.forEach((col, i) => pending.push({ table: ident(m![1]), column: col, to: ident(m![3]), toColumn: to[i] }))
      continue
    }
    if (/^(create|alter|drop|insert|update|delete|comment|grant|set|begin|commit|use|create\s+index)\b/i.test(text)) {
      const kind = text.split(/\s+/).slice(0, 2).join(' ').toUpperCase()
      if (!warnings.includes(`${kind} ignored`)) warnings.push(`${kind} ignored`)
      continue
    }
    return { ok: false, error: `Unrecognized SQL statement: "${text.slice(0, 50)}${text.length > 50 ? '…' : ''}"`, line }
  }
  if (!tables.length) return { ok: false, error: 'No CREATE TABLE found', line: 1 }
  for (const p of pending) {
    const child = tables.find((t) => t.name === p.table)
    const parent = tables.find((t) => t.name === p.to)
    const col = child?.columns.find((c) => c.name === p.column)
    if (!child || !col) { warnings.push(`FOREIGN KEY ${p.table}.${p.column} skipped (column does not exist)`); continue }
    col.fk = true
    // a parent table outside this SQL (e.g. already on the canvas) is still kept; the importer matches it
    const toColumn = p.toColumn ?? parent?.columns.find((c) => c.pk)?.name
    // a unique FK (or the only PK) → 1-1, otherwise many-to-one
    const pkCols = child.columns.filter((c) => c.pk)
    const one = col.unique || (col.pk && pkCols.length === 1)
    relations.push({ from: child.name, fromColumn: col.name, to: parent?.name ?? p.to, toColumn, card: one ? '1-1' : 'n-1', ...(col.nullable ? { optional: true } : {}) })
  }
  return { ok: true, tables, relations, warnings }
}

const qi = (name: string) => (/^[a-z_][a-z0-9_]*$/i.test(name) ? name : `"${name.replace(/"/g, '""')}"`)

/** SQL DDL (PostgreSQL-ish) from tables & relations. Relations without columns are written as comments. */
export function serializeSql(tables: ErdTable[], relations: ErdRelation[]): string {
  return tables.map((t) => {
    const pk = t.columns.filter((c) => c.pk)
    const lines = t.columns.map((c) => {
      const parts = [qi(c.name), c.type || 'text']
      if (c.pk && pk.length === 1) parts.push('PRIMARY KEY')
      else if (!c.nullable) parts.push('NOT NULL')
      if (c.unique && !c.pk) parts.push('UNIQUE')
      return `  ${parts.join(' ')}`
    })
    if (pk.length > 1) lines.push(`  PRIMARY KEY (${pk.map((c) => qi(c.name)).join(', ')})`)
    const notes: string[] = []
    for (const r of relations.filter((r) => r.from === t.name)) {
      if (r.fromColumn && r.toColumn) lines.push(`  FOREIGN KEY (${qi(r.fromColumn)}) REFERENCES ${qi(r.to)}(${qi(r.toColumn)})`)
      else notes.push(`-- relation ${t.name} ${r.card.toUpperCase()} ${r.to}${r.label ? ` (${r.label})` : ''}`)
    }
    return `${notes.length ? `${notes.join('\n')}\n` : ''}CREATE TABLE ${qi(t.name)} (\n${lines.join(',\n')}\n);`
  }).join('\n\n')
}

// ---------------------------------------------------------------- Mermaid erDiagram

const ER_REL = /^("[^"]+"|[\w-]+)\s*([|}][|o]|[|}]o|o[|}]|\|\||\}\|)\s*(--|\.\.)\s*([|o][|{]|o\{|\|\{|\|\||o\|)\s*("[^"]+"|[\w-]+)\s*:\s*(.*)$/
const ER_ENTITY = /^("[^"]+"|[\w-]+)(?:\s*\[\s*"?([^"\]]*)"?\s*\])?\s*\{\s*$/

/** Mermaid `erDiagram` → tables & relations (table-level relations, no columns). */
export function parseMermaidEr(src: string): ErdParse {
  const lines = src.split('\n')
  const tables: ErdTable[] = []
  const relations: ErdRelation[] = []
  const alias = new Map<string, string>()
  let header = false
  let open: ErdTable | null = null
  const table = (raw: string) => {
    const id = unquote(raw)
    const name = alias.get(id) ?? id
    let t = tables.find((x) => x.name === name)
    if (!t) { t = { name, columns: [] }; tables.push(t) }
    return t
  }
  for (let i = 0; i < lines.length; i++) {
    const no = i + 1
    const l = lines[i].replace(/%%.*$/, '').trim()
    if (!l) continue
    if (!header) {
      if (!/^erDiagram\b/i.test(l)) return { ok: false, error: 'Diagram must start with "erDiagram"', line: no }
      header = true
      continue
    }
    if (open) {
      if (l === '}') { open = null; continue }
      const m = l.match(/^([\w()[\],.-]+(?:\[\])?)\s+([\w-]+)((?:\s+(?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*)?)\s*(?:"([^"]*)")?$/i)
      if (!m) return { ok: false, error: `Unrecognized attribute: "${l}" (format: type name [PK|FK|UK] ["comment"])`, line: no }
      const keys = m[3].toUpperCase()
      open.columns.push({
        id: cid(), name: m[2], type: m[1],
        ...(keys.includes('PK') ? { pk: true } : {}), ...(keys.includes('FK') ? { fk: true } : {}),
        ...(keys.includes('UK') ? { unique: true } : {}), ...(m[4] ? { note: m[4] } : {}),
      })
      continue
    }
    let m: RegExpMatchArray | null
    if (/^direction\s+\w+$/i.test(l) || /^title\b/i.test(l)) continue
    if ((m = l.match(ER_ENTITY))) {
      if (m[2]) alias.set(unquote(m[1]), m[2].trim())
      open = table(m[1])
      continue
    }
    if ((m = l.match(ER_REL))) {
      const left = m[2], right = m[4]
      const card = `${/[{}]/.test(left) ? 'n' : '1'}-${/[{}]/.test(right) ? 'n' : '1'}` as Cardinality
      const label = unquote(m[6]).trim()
      relations.push({ from: table(m[1]).name, to: table(m[5]).name, card, ...(label ? { label } : {}), ...(m[3] === '..' || /o/.test(left + right) ? { optional: true } : {}) })
      continue
    }
    if ((m = l.match(/^("[^"]+"|[\w-]+)(?:\s*\[\s*"?([^"\]]*)"?\s*\])?$/))) {
      if (m[2]) alias.set(unquote(m[1]), m[2].trim())
      table(m[1])
      continue
    }
    return { ok: false, error: `Unrecognized line: "${l}"`, line: no }
  }
  if (!header) return { ok: false, error: 'Empty diagram', line: 1 }
  if (open) return { ok: false, error: `Entity "${open.name}" is not closed with "}"`, line: lines.length }
  if (!tables.length) return { ok: false, error: 'No entities found', line: lines.length }
  return { ok: true, tables, relations, warnings: [] }
}

export const ERD_SYNTAX_HINT = `SQL: CREATE TABLE users (id serial PRIMARY KEY, email varchar(255) NOT NULL UNIQUE); CREATE TABLE orders (id bigint PRIMARY KEY, user_id int NOT NULL REFERENCES users(id), total numeric(12,2)); — inline REFERENCES, table-level FOREIGN KEY (…) REFERENCES t(…), composite PRIMARY KEY (…), and ALTER TABLE … ADD FOREIGN KEY are supported; a unique FK becomes 1-1, otherwise N-1.
Mermaid: erDiagram / CUSTOMER ||--o{ ORDER : places / CUSTOMER { string id PK  string email UK "login" }  (|| one, o| zero-or-one, }o / o{ zero-or-many, }| / |{ one-or-many; .. = non-identifying).`
