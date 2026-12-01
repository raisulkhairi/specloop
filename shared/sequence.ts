/**
 * Sequence diagram (UML) — pure data without React so it can be used by the UI and export.
 * The text representation uses a subset of the Mermaid `sequenceDiagram` syntax.
 *
 * Model: `messages` is an ordered list of STEPS — arrow messages or notes. Everything tied to
 * time (note, activate/deactivate, create/destroy) is attached to a step, so fragment indices,
 * order and undo stay consistent when steps are added/removed/moved.
 */
export const PARTICIPANT_KINDS = ['participant', 'actor', 'database', 'queue'] as const
export type ParticipantKind = (typeof PARTICIPANT_KINDS)[number]
export const MESSAGE_KINDS = ['sync', 'async', 'reply'] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]
export const FRAGMENT_KINDS = ['loop', 'alt', 'opt', 'par'] as const
export type FragmentKind = (typeof FRAGMENT_KINDS)[number]
export const NOTE_PLACEMENTS = ['over', 'left', 'right'] as const
export type NotePlacement = (typeof NOTE_PLACEMENTS)[number]

export type Participant = { id: string; label: string; kind: ParticipantKind }
/**
 * One step. Arrow message: from → to (from === to → self-message).
 * Note (`kind: 'note'`): attached to `from` (and `to` when `over` two participants); `label` = note content.
 */
export type Message = {
  id: string
  from: string
  to: string
  label: string
  kind: MessageKind | 'note'
  placement?: NotePlacement
  /** manual activation mode: participants that start/stop being active at this step */
  activate?: string[]
  deactivate?: string[]
  /** this message creates a participant (header appears on this row) / destroys a participant (lifeline ends + X) */
  creates?: string
  destroys?: string
}
/** start/end = step indices (inclusive). elses: `else` (alt) / `and` (par) separators before step `at`. */
export type Fragment = { id: string; kind: FragmentKind; label: string; start: number; end: number; elses: { at: number; label: string }[] }
/** Participant grouping box (`box`). */
export type Box = { id: string; label: string; color: string; participants: string[] }
export type SequenceData = {
  title: string
  color: string
  autonumber: boolean
  participants: Participant[]
  messages: Message[]
  fragments: Fragment[]
  /** 'auto' (default): sync activates the receiver, reply ends the sender. 'manual': only explicit activate/deactivate. */
  activation?: 'auto' | 'manual'
  boxes?: Box[]
}

export const rid = (p: string) => `${p}${Math.random().toString(36).slice(2, 8)}`
export const isNote = (m: Message) => m.kind === 'note'

export const SEQUENCE_SYNTAX_HINT = `Mermaid sequenceDiagram syntax, one statement per line:
title: Checkout
autonumber                      (optional: number every message)
actor User                      (participant kinds: participant, actor, database, queue)
participant API as API Gateway  (id "API", shown as "API Gateway"; ids have no spaces)
database DB
box #3b82f6 Backend             (optional: group the participants declared until "end")
  participant Svc
end
User->>API: POST /checkout      (->> sync call, -) async message, -->> reply/return; same id on both sides = self-message)
API-)Queue: publish event
API-->>User: 200 OK
note over API: validate token   (also: note over A,B: … / note left of A: … / note right of A: …; <br> = new line)
loop every item / alt valid ... else invalid ... end / opt cache hit ... end / par ... and ... end   (fragments, can nest)
create participant Job          (on the line before the message that creates it; its header appears there)
destroy Job                     (on the line before the message that ends its lifeline)
Activation bars are automatic (sync activates the receiver, reply ends the sender). For manual control use A->>+B / B-->>-A or "activate B" / "deactivate B" lines; then only explicit activations are drawn.
Participants used without declaration are created automatically (kind participant), in order of first use.`

// ---------------------------------------------------------------- parse / serialize

const ARROWS: [string, MessageKind][] = [['-->>', 'reply'], ['->>', 'sync'], ['--)', 'reply'], ['-)', 'async'], ['-->', 'reply'], ['->', 'sync']]
const ARROW_RE = /^([^\s:+-][^:]*?)\s*(-->>|->>|--\)|-\)|-->|->)\s*([+-]?)\s*([^:]+?)\s*(?::\s*(.*))?$/
const PART_RE = /^(create\s+)?(participant|actor|database|queue)\s+(\S+)(?:\s+as\s+(.+))?$/i
const FRAG_RE = /^(loop|alt|opt|par|critical|break)\b\s*(.*)$/i
const NOTE_RE = /^note\s+(over|left\s+of|right\s+of)\s+([^:,\s]+)\s*(?:,\s*([^:\s]+))?\s*:\s*(.*)$/i
const BOX_RE = /^box\b\s*(.*)$/i
const IGNORE_LINE_RE = /^(link|links|properties|details)\b/i
const NAMED_COLORS = new Set(['transparent', 'aqua', 'black', 'blue', 'fuchsia', 'gray', 'grey', 'green', 'lime', 'maroon', 'navy', 'olive', 'orange', 'purple', 'red', 'silver', 'teal', 'white', 'yellow', 'pink', 'cyan', 'magenta', 'lightblue', 'lightgreen', 'lightyellow', 'lightgray', 'lightgrey', 'violet', 'indigo', 'gold', 'coral', 'salmon', 'khaki', 'plum', 'orchid', 'tan', 'beige', 'ivory', 'lavender', 'wheat'])

/** `box` header → color + label. Color: hex, rgb()/rgba(), or a common CSS color name. */
function parseBoxHeader(rest: string): { color: string; label: string } {
  const s = rest.trim()
  const fn = s.match(/^(rgba?\([^)]*\))\s*(.*)$/i)
  if (fn) return { color: fn[1], label: fn[2].trim() }
  const [first, ...more] = s.split(/\s+/)
  if (first && (/^#[0-9a-f]{3,8}$/i.test(first) || NAMED_COLORS.has(first.toLowerCase()))) return { color: first, label: more.join(' ') }
  return { color: '', label: s }
}

const noteText = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').trim()

export type ParseResult = { ok: true; data: SequenceData } | { ok: false; error: string; line: number }
type Frame = { t: 'frag'; f: Fragment } | { t: 'box'; b: Box } | { t: 'ignore' }

export function parseSequence(src: string, base: Partial<SequenceData> = {}): ParseResult {
  const participants: Participant[] = []
  const messages: Message[] = []
  const fragments: Fragment[] = []
  const boxes: Box[] = []
  const stack: Frame[] = []
  let title = '', autonumber = false, manual = false
  let pendingCreate: { id: string; line: number } | null = null
  let pendingDestroy: { id: string; line: number } | null = null
  const ensure = (id: string, kind: ParticipantKind = 'participant', label?: string) => {
    const p = participants.find((x) => x.id === id)
    if (p) { if (label) p.label = label; if (kind !== 'participant') p.kind = kind; return }
    participants.push({ id, label: label ?? id, kind })
    const box = [...stack].reverse().find((f) => f.t === 'box')
    if (box?.t === 'box') box.b.participants.push(id)
  }
  const lines = src.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/%%.*$/, '').trim()
    const no = i + 1
    if (!line || /^sequenceDiagram$/i.test(line)) continue
    let m: RegExpMatchArray | null
    if ((m = line.match(/^title\s*:?\s*(.*)$/i))) { title = m[1].trim(); continue }
    if (/^autonumber\b/i.test(line)) { autonumber = true; continue }
    if ((m = line.match(PART_RE))) {
      const id = m[3]
      if (m[1] && participants.some((p) => p.id === id)) return { ok: false, error: `"create": participant "${id}" already exists`, line: no }
      ensure(id, m[2].toLowerCase() as ParticipantKind, m[4]?.trim().replace(/^"(.*)"$/, '$1'))
      if (m[1]) pendingCreate = { id, line: no }
      continue
    }
    if ((m = line.match(/^destroy\s+(\S+)$/i))) { ensure(m[1]); pendingDestroy = { id: m[1], line: no }; continue }
    if ((m = line.match(/^(activate|deactivate)\s+(\S+)$/i))) {
      manual = true
      const prev = [...messages].reverse().find((x) => !isNote(x))
      if (prev) { const k = m[1].toLowerCase() as 'activate' | 'deactivate'; prev[k] = [...(prev[k] ?? []), m[2]] }
      ensure(m[2])
      continue
    }
    if ((m = line.match(NOTE_RE))) {
      const a = m[2], b = m[3] ?? m[2]
      const placement: NotePlacement = /^over/i.test(m[1]) ? 'over' : /^left/i.test(m[1]) ? 'left' : 'right'
      if (placement !== 'over' && m[3]) return { ok: false, error: `"note ${m[1]}" only applies to one participant`, line: no }
      ensure(a); ensure(b)
      messages.push({ id: rid('n'), from: a, to: b, label: noteText(m[4]), kind: 'note', placement })
      continue
    }
    if ((m = line.match(FRAG_RE))) {
      const k = m[1].toLowerCase()
      const kind: FragmentKind = k === 'critical' || k === 'break' ? 'opt' : (k as FragmentKind)
      const label = k === 'critical' || k === 'break' ? `${k}: ${m[2].trim()}` : m[2].trim()
      const f: Fragment = { id: rid('f'), kind, label, start: messages.length, end: -1, elses: [] }
      fragments.push(f) // opening order → outer fragment first
      stack.push({ t: 'frag', f })
      continue
    }
    if ((m = line.match(BOX_RE))) {
      if (stack.length) return { ok: false, error: '"box" is only allowed at the top level', line: no }
      const b: Box = { id: rid('b'), ...parseBoxHeader(m[1]), participants: [] }
      boxes.push(b)
      stack.push({ t: 'box', b })
      continue
    }
    if (/^rect\b/i.test(line)) { stack.push({ t: 'ignore' }); continue }
    if ((m = line.match(/^(else|and|option)\b\s*(.*)$/i))) {
      const top = stack.at(-1)
      if (top?.t !== 'frag') return { ok: false, error: `"${m[1]}" outside an alt/par block`, line: no }
      top.f.elses.push({ at: messages.length, label: m[2].trim() })
      continue
    }
    if (/^end$/i.test(line)) {
      const top = stack.pop()
      if (!top) return { ok: false, error: '"end" without an opening block (loop/alt/opt/par/box)', line: no }
      if (top.t === 'frag') top.f.end = messages.length - 1
      continue
    }
    if (IGNORE_LINE_RE.test(line)) continue
    if ((m = line.match(ARROW_RE))) {
      const from = m[1].trim(), to = m[4].trim()
      if (/\s/.test(from) || /\s/.test(to)) return { ok: false, error: `Participant id must not contain spaces: "${/\s/.test(from) ? from : to}" (use "participant Id as Label")`, line: no }
      ensure(from); ensure(to)
      const kind = ARROWS.find(([a]) => a === m![2])![1]
      const msg: Message = { id: rid('m'), from, to, label: (m[5] ?? '').trim(), kind }
      if (m[3] === '+') { manual = true; msg.activate = [to] }
      if (m[3] === '-') { manual = true; msg.deactivate = [from] }
      if (pendingCreate) {
        if (pendingCreate.id !== to && pendingCreate.id !== from) return { ok: false, error: `The message after "create ${pendingCreate.id}" must involve ${pendingCreate.id}`, line: no }
        msg.creates = pendingCreate.id
        pendingCreate = null
      }
      if (pendingDestroy) {
        if (pendingDestroy.id !== to && pendingDestroy.id !== from) return { ok: false, error: `The message after "destroy ${pendingDestroy.id}" must involve ${pendingDestroy.id}`, line: no }
        msg.destroys = pendingDestroy.id
        pendingDestroy = null
      }
      messages.push(msg)
      continue
    }
    return { ok: false, error: `Unrecognized line: "${line}"`, line: no }
  }
  if (stack.length) return { ok: false, error: 'Block not closed with "end"', line: lines.length }
  if (pendingCreate) return { ok: false, error: `"create ${pendingCreate.id}" must be followed by a message`, line: pendingCreate.line }
  if (pendingDestroy) return { ok: false, error: `"destroy ${pendingDestroy.id}" must be followed by a message`, line: pendingDestroy.line }
  if (!participants.length) return { ok: false, error: 'Empty diagram: add at least one participant or message', line: 1 }
  const frags = fragments
    .filter((f) => f.end >= f.start)
    .map((f) => ({ ...f, elses: f.elses.filter((e) => e.at > f.start && e.at <= f.end) }))
  return {
    ok: true,
    data: {
      color: base.color ?? DEFAULT_SEQ_COLOR, title, autonumber, participants, messages, fragments: frags,
      activation: manual ? 'manual' : 'auto',
      boxes: boxes.filter((b) => b.participants.length),
    },
  }
}

const ARROW_OF: Record<MessageKind, string> = { sync: '->>', async: '-)', reply: '-->>' }
const declare = (p: Participant) => `${p.kind} ${p.id}${p.label !== p.id ? ` as ${p.label}` : ''}`

export function serializeSequence(d: SequenceData): string {
  const out: string[] = ['sequenceDiagram']
  if (d.title) out.push(`title: ${d.title}`)
  if (d.autonumber) out.push('autonumber')
  const created = new Set(d.messages.map((m) => m.creates).filter(Boolean))
  const boxes = d.boxes ?? []
  const emitted = new Set<string>()
  for (const p of d.participants) {
    if (emitted.has(p.id) || created.has(p.id)) continue
    const box = boxes.find((b) => b.participants.includes(p.id))
    if (box) {
      out.push(`box${box.color ? ` ${box.color}` : ''}${box.label ? ` ${box.label}` : ''}`)
      for (const q of d.participants) if (box.participants.includes(q.id) && !created.has(q.id)) { out.push(`  ${declare(q)}`); emitted.add(q.id) }
      out.push('end')
    } else { out.push(declare(p)); emitted.add(p.id) }
  }
  const manual = d.activation === 'manual'
  const depth = fragmentDepths(d.fragments)
  const byId = new Map(d.participants.map((p) => [p.id, p]))
  let ind = 0
  const pad = () => '  '.repeat(ind)
  d.messages.forEach((m, i) => {
    d.fragments.map((f, k) => ({ f, k })).filter(({ f }) => f.start === i).sort((a, b) => depth[a.k] - depth[b.k])
      .forEach(({ f }) => { out.push(`${pad()}${f.kind}${f.label ? ` ${f.label}` : ''}`); ind++ })
    d.fragments.map((f, k) => ({ f, k })).sort((a, b) => depth[b.k] - depth[a.k]).forEach(({ f }) => {
      for (const e of f.elses) if (e.at === i) out.push(`${'  '.repeat(Math.max(0, ind - 1))}${f.kind === 'par' ? 'and' : 'else'}${e.label ? ` ${e.label}` : ''}`)
    })
    if (isNote(m)) {
      const where = m.placement === 'left' ? `left of ${m.from}` : m.placement === 'right' ? `right of ${m.from}` : `over ${m.from}${m.to !== m.from ? `,${m.to}` : ''}`
      out.push(`${pad()}note ${where}: ${m.label.replace(/\n/g, '<br>')}`)
    } else {
      if (m.creates && byId.get(m.creates)) out.push(`${pad()}create ${declare(byId.get(m.creates)!)}`)
      if (m.destroys) out.push(`${pad()}destroy ${m.destroys}`)
      const plus = manual && m.activate?.includes(m.to) ? '+' : ''
      const minus = !plus && manual && m.deactivate?.includes(m.from) ? '-' : ''
      out.push(`${pad()}${m.from}${ARROW_OF[m.kind as MessageKind]}${plus}${minus}${m.to}: ${m.label}`)
      if (manual) {
        for (const p of m.activate ?? []) if (!(plus && p === m.to)) out.push(`${pad()}activate ${p}`)
        for (const p of m.deactivate ?? []) if (!(minus && p === m.from)) out.push(`${pad()}deactivate ${p}`)
      }
    }
    d.fragments.map((f, k) => ({ f, k })).filter(({ f }) => f.end === i).sort((a, b) => depth[b.k] - depth[a.k])
      .forEach(() => { ind = Math.max(0, ind - 1); out.push(`${pad()}end`) })
  })
  return out.join('\n')
}

/** Nesting depth of each fragment (0 = outermost). Lower index = outer when ranges are equal. */
export function fragmentDepths(fs: Fragment[]): number[] {
  return fs.map((f, i) => fs.filter((g, j) => j !== i && g.start <= f.start && g.end >= f.end && (g.start < f.start || g.end > f.end || j < i)).length)
}

// ---------------------------------------------------------------- edit operations (immutable)

export const DEFAULT_SEQ_COLOR = '#7c3aed'

export function insertMessage(d: SequenceData, at: number, m: Message): SequenceData {
  const sh = (v: number) => (v >= at ? v + 1 : v)
  return {
    ...d,
    messages: [...d.messages.slice(0, at), m, ...d.messages.slice(at)],
    fragments: d.fragments.map((f) => ({ ...f, start: sh(f.start), end: f.end >= at ? f.end + 1 : f.end, elses: f.elses.map((e) => ({ ...e, at: sh(e.at) })) })),
  }
}

export function removeMessage(d: SequenceData, i: number): SequenceData {
  const sh = (v: number) => (v > i ? v - 1 : v)
  return {
    ...d,
    messages: d.messages.filter((_, k) => k !== i),
    fragments: d.fragments
      .map((f) => ({ ...f, start: sh(f.start), end: f.end >= i ? f.end - 1 : f.end, elses: f.elses.map((e) => ({ ...e, at: sh(e.at) })) }))
      .filter((f) => f.end >= f.start)
      .map((f) => ({ ...f, elses: f.elses.filter((e) => e.at > f.start && e.at <= f.end) })),
  }
}

export function moveMessage(d: SequenceData, i: number, dir: -1 | 1): SequenceData {
  const j = i + dir
  if (j < 0 || j >= d.messages.length) return d
  const messages = [...d.messages]
  ;[messages[i], messages[j]] = [messages[j], messages[i]]
  return { ...d, messages }
}

export function removeParticipant(d: SequenceData, id: string): SequenceData {
  let out: SequenceData = {
    ...d,
    participants: d.participants.filter((p) => p.id !== id),
    boxes: (d.boxes ?? []).map((b) => ({ ...b, participants: b.participants.filter((p) => p !== id) })).filter((b) => b.participants.length),
  }
  for (let i = out.messages.length - 1; i >= 0; i--) if (out.messages[i].from === id || out.messages[i].to === id) out = removeMessage(out, i)
  // activation references in other steps
  out = { ...out, messages: out.messages.map((m) => ({ ...m, activate: m.activate?.filter((p) => p !== id), deactivate: m.deactivate?.filter((p) => p !== id) })) }
  return out
}

export function moveParticipant(d: SequenceData, id: string, dir: -1 | 1): SequenceData {
  const i = d.participants.findIndex((p) => p.id === id), j = i + dir
  if (i < 0 || j < 0 || j >= d.participants.length) return d
  const participants = [...d.participants]
  ;[participants[i], participants[j]] = [participants[j], participants[i]]
  return { ...d, participants }
}

/** New unique participant id derived from the label. */
export function participantId(d: SequenceData, label: string): string {
  const base = label.replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'P'
  let id = base, n = 2
  while (d.participants.some((p) => p.id === id)) id = `${base}${n++}`
  return id
}

/**
 * Switch activation mode. auto → manual inserts explicit markers equivalent to the automatic result
 * (sync → activate receiver, reply → deactivate sender), so the rendering does not change. manual → auto removes the markers.
 */
export function setActivationMode(d: SequenceData, mode: 'auto' | 'manual'): SequenceData {
  if ((d.activation ?? 'auto') === mode) return d
  if (mode === 'auto') return { ...d, activation: 'auto', messages: d.messages.map(({ activate: _a, deactivate: _d, ...m }) => m) }
  return {
    ...d,
    activation: 'manual',
    messages: d.messages.map((m) =>
      isNote(m) || m.from === m.to ? m
      : m.kind === 'sync' ? { ...m, activate: [m.to] }
      : m.kind === 'reply' ? { ...m, deactivate: [m.from] }
      : m),
  }
}

/** Display number of each step (notes are unnumbered → null). */
export function messageNumbers(d: SequenceData): (number | null)[] {
  let n = 0
  return d.messages.map((m) => (isNote(m) ? null : ++n))
}

// ---------------------------------------------------------------- layout

export const SEQ = {
  PAD: 20, TITLE_H: 34, BOX_H: 24, HEAD_H: 56, ROW: 46, SELF_ROW: 66, CREATE_ROW: 74,
  FRAG_TOP: 30, FRAG_BOTTOM: 14, ELSE_GAP: 26, ACT_W: 10, FRAG_MARGIN: 64, NEST: 10, NOTE_LINE: 15,
}
const textW = (s: string, px = 6.8) => Math.max(0, ...s.split('\n').map((l) => l.length)) * px
const noteSize = (m: Message) => ({ w: Math.max(80, textW(m.label, 6.6) + 22), h: m.label.split('\n').length * SEQ.NOTE_LINE + 14 })

export type SeqRect = { x1: number; y1: number; x2: number; y2: number }
export type SeqLayout = {
  width: number
  height: number
  /** header of each column; `y` = top of header (participants created by a message appear mid-diagram) */
  heads: { col: number; y: number }[]
  /** bottom header (absent for destroyed participants) */
  bottomHeads: { col: number; y: number }[]
  lifelines: { col: number; y1: number; y2: number; destroyed: boolean }[]
  cols: { id: string; x: number; w: number }[]
  /** per step: arrow (line y, x1→x2) or note (rect) */
  rows: { y: number; x1: number; x2: number; self: boolean; note?: SeqRect }[]
  activations: { col: number; y1: number; y2: number; depth: number }[]
  frags: (SeqRect & { elses: number[] })[]
  boxes: SeqRect[]
}

export const headWidth = (p: Participant) => Math.max(110, textW(p.label, 7.6) + 34)

export function layoutSequence(d: SequenceData): SeqLayout {
  const { PAD, HEAD_H, ROW, SELF_ROW, CREATE_ROW, FRAG_TOP, FRAG_BOTTOM, ELSE_GAP, ACT_W, FRAG_MARGIN, NEST, BOX_H } = SEQ
  const idx = new Map(d.participants.map((p, i) => [p.id, i]))
  const n = d.participants.length
  const heads = d.participants.map(headWidth)
  const numW = d.autonumber ? 22 : 0
  const depths = fragmentDepths(d.fragments)
  const maxNest = d.fragments.length ? Math.max(...depths) + 1 : 0
  const edgeMargin = d.fragments.length ? FRAG_MARGIN + maxNest * NEST : 0
  const boxes = d.boxes ?? []
  const boxOf = (col: number) => boxes.findIndex((b) => b.participants.includes(d.participants[col].id))
  const auto = (d.activation ?? 'auto') === 'auto'

  // ---- spacing between adjacent columns
  const gaps = Array.from({ length: Math.max(0, n - 1) }, (_, i) => heads[i] / 2 + heads[i + 1] / 2 + 44 + (boxOf(i) !== boxOf(i + 1) && (boxOf(i) >= 0 || boxOf(i + 1) >= 0) ? 24 : 0))
  const need = (lo: number, hi: number, w: number) => {
    const span = gaps.slice(lo, hi).reduce((s, g) => s + g, 0)
    if (span < w) gaps[hi - 1] += w - span
  }
  let leftExtra = 0, rightExtra = 0
  for (const m of d.messages) {
    const a = idx.get(m.from), b = idx.get(m.to)
    if (a === undefined || b === undefined) continue
    if (isNote(m)) {
      const w = noteSize(m).w
      if (m.placement === 'left') { if (a > 0) gaps[a - 1] = Math.max(gaps[a - 1], w + 24 + heads[a - 1] / 2 - 40); else leftExtra = Math.max(leftExtra, w + 16) }
      else if (m.placement === 'right') { if (a < n - 1) gaps[a] = Math.max(gaps[a], w + 24 + heads[a + 1] / 2 - 40); else rightExtra = Math.max(rightExtra, w + 16) }
      else if (a === b) { if (a > 0) gaps[a - 1] = Math.max(gaps[a - 1], w / 2 + 50); if (a < n - 1) gaps[a] = Math.max(gaps[a], w / 2 + 50); if (a === 0) leftExtra = Math.max(leftExtra, w / 2); if (a === n - 1) rightExtra = Math.max(rightExtra, w / 2) }
      else need(Math.min(a, b), Math.max(a, b), w - 60)
      continue
    }
    const w = textW(m.label) + numW + 44
    if (a === b) { if (a < n - 1) gaps[a] = Math.max(gaps[a], w + 30); else rightExtra = Math.max(rightExtra, w + 20); continue }
    need(Math.min(a, b), Math.max(a, b), w)
  }
  const x0 = PAD + Math.max((heads[0] ?? 110) / 2, edgeMargin, leftExtra) + (boxes.length ? 12 : 0)
  const xs: number[] = []
  d.participants.forEach((_, i) => xs.push(i === 0 ? x0 : xs[i - 1] + gaps[i - 1]))
  const lastX = xs.at(-1) ?? x0
  const titleW = d.title ? PAD + textW(d.title, 9) + PAD : 0
  const width = Math.max(titleW, lastX + Math.max((heads.at(-1) ?? 110) / 2, edgeMargin, rightExtra) + PAD + (boxes.length ? 12 : 0), 220)

  // ---- vertical steps
  const boxTop = PAD + (d.title ? SEQ.TITLE_H : 0)
  const top = boxTop + (boxes.length ? BOX_H : 0)
  const headY: number[] = d.participants.map(() => top)
  const lifeEnd: (number | null)[] = d.participants.map(() => null)
  let y = top + HEAD_H + 26
  const frags = d.fragments.map(() => ({ x1: 0, y1: 0, x2: 0, y2: 0, elses: [] as number[] }))
  const rows: SeqLayout['rows'] = []
  const activations: SeqLayout['activations'] = []
  const stacks: { y1: number }[][] = d.participants.map(() => [])
  /** Edge point of the innermost activation bar in column `col` on side `dir` (-1 left, 1 right); the lifeline if inactive. */
  const edge = (col: number, dir: number) => {
    const len = stacks[col].length
    return len ? xs[col] + ((len - 1) * ACT_W) / 2 + (dir * ACT_W) / 2 : xs[col]
  }
  const close = (col: number, y2: number) => {
    const s = stacks[col].pop()
    if (s) activations.push({ col, y1: s.y1, y2, depth: stacks[col].length })
  }
  const col = (id: string) => idx.get(id)
  const altSnap = new Map<number, { y1: number }[][]>()

  d.messages.forEach((m, i) => {
    d.fragments.map((f, k) => ({ f, k })).filter(({ f }) => f.start === i).sort((a, b) => depths[a.k] - depths[b.k])
      .forEach(({ k }) => { frags[k].y1 = y; y += FRAG_TOP; if (d.fragments[k].kind === 'alt') altSnap.set(k, stacks.map((st) => [...st])) })
    d.fragments.forEach((f, k) => f.elses.forEach((e) => {
      if (e.at !== i) return
      frags[k].elses.push(y)
      // the next alt branch starts from the same activation state as the start of the alt
      const snap = altSnap.get(k)
      if (snap) stacks.forEach((st, c) => {
        while (st.length && !snap[c].includes(st.at(-1)!)) close(c, y)
        for (let q = st.length; q < snap[c].length; q++) st.push({ y1: y + ELSE_GAP - 4 })
      })
      y += ELSE_GAP
    }))
    const a = col(m.from) ?? 0, b = col(m.to) ?? 0

    if (isNote(m)) {
      const { h } = noteSize(m)
      let { w } = noteSize(m)
      let x1: number
      if (m.placement === 'left') x1 = xs[a] - 12 - w
      else if (m.placement === 'right') x1 = xs[a] + 12
      else {
        // over: centered on the participant; over A,B: spans from A to B
        const pad = a === b ? 0 : 40
        const lo = Math.min(xs[a], xs[b]) - pad, hi = Math.max(xs[a], xs[b]) + pad
        w = Math.max(w, hi - lo)
        x1 = (lo + hi) / 2 - w / 2
      }
      rows.push({ y: y + 6, x1: 0, x2: 0, self: false, note: { x1, y1: y + 6, x2: x1 + w, y2: y + 6 + h } })
      y += h + 18
      closeFrags(i)
      return
    }

    const self = a === b
    const creating = m.creates !== undefined && col(m.creates) !== undefined && !self
    const ay = y + (self ? 20 : creating ? CREATE_ROW / 2 : ROW - 16)
    if (creating) headY[col(m.creates!)!] = ay - HEAD_H / 2
    let x1: number, x2: number
    const act = (list: string[] | undefined, y1: number) => list?.forEach((p) => { const c = col(p); if (c !== undefined) stacks[c].push({ y1 }) })
    const deact = (list: string[] | undefined, y2: number) => list?.forEach((p) => { const c = col(p); if (c !== undefined) close(c, y2) })
    if (self) {
      // loop to the right, then come back 22px below
      x1 = edge(a, 1)
      if (auto) {
        if (m.kind === 'sync') { stacks[a].push({ y1: ay + 16 }); x2 = edge(a, 1); close(a, ay + 34) }
        else if (m.kind === 'reply' && stacks[a].length > 1) { close(a, ay); x2 = edge(a, 1) }
        else x2 = x1
      } else {
        act(m.activate, ay + 16)
        x2 = edge(a, 1)
        deact(m.deactivate, ay + 26)
      }
    } else {
      const dir = Math.sign(xs[b] - xs[a])
      x1 = edge(a, dir)
      if (auto) {
        if (m.kind === 'sync') stacks[b].push({ y1: ay - 6 })
        if (m.kind === 'reply') close(a, ay + 6)
      } else {
        act(m.activate, ay - 6)
        deact(m.deactivate, ay + 6)
      }
      x2 = creating ? xs[b] - (dir * heads[b]) / 2 : edge(b, -dir)
    }
    if (m.destroys !== undefined) {
      const c = col(m.destroys)
      if (c !== undefined) { while (stacks[c].length) close(c, ay); lifeEnd[c] = ay }
    }
    rows.push({ y: ay, x1, x2, self })
    y += self ? SELF_ROW : creating ? CREATE_ROW : ROW
    closeFrags(i)
  })

  function closeFrags(i: number) {
    d.fragments.map((f, k) => ({ f, k })).filter(({ f }) => f.end === i).sort((a, b) => depths[b.k] - depths[a.k])
      .forEach(({ k }) => { y += FRAG_BOTTOM; frags[k].y2 = y - 4 })
  }

  y += 18
  stacks.forEach((st, c) => { while (st.length) close(c, y - 8) })

  d.fragments.forEach((f, k) => {
    const steps = d.messages.slice(f.start, f.end + 1)
    const cs = steps.flatMap((m) => [col(m.from) ?? 0, col(m.to) ?? 0])
    const lo = cs.length ? Math.min(...cs) : 0, hi = cs.length ? Math.max(...cs) : 0
    const hasSelfAtHi = steps.some((m) => !isNote(m) && m.from === m.to && col(m.from) === hi)
    const margin = FRAG_MARGIN + (maxNest - 1 - depths[k]) * NEST
    let x1 = xs[lo] - margin
    let x2 = Math.max(xs[hi] + margin, hasSelfAtHi ? xs[hi] + 60 + margin / 2 : 0)
    rows.slice(f.start, f.end + 1).forEach((r) => { if (r.note) { x1 = Math.min(x1, r.note.x1 - 12); x2 = Math.max(x2, r.note.x2 + 12) } })
    frags[k].x1 = x1
    frags[k].x2 = Math.max(x2, x1 + textW(f.label) + 90)
  })

  const bottomHead = y
  const destroyed = (c: number) => lifeEnd[c] !== null
  return {
    width: Math.ceil(width), height: Math.ceil(bottomHead + HEAD_H + PAD + (boxes.length ? 10 : 0)),
    heads: d.participants.map((_, c) => ({ col: c, y: headY[c] })),
    bottomHeads: d.participants.map((_, c) => ({ col: c, y: bottomHead })).filter((h) => !destroyed(h.col)),
    lifelines: d.participants.map((_, c) => ({ col: c, y1: headY[c] + HEAD_H, y2: lifeEnd[c] ?? bottomHead, destroyed: destroyed(c) })),
    cols: d.participants.map((p, i) => ({ id: p.id, x: xs[i], w: heads[i] })),
    rows, activations, frags,
    boxes: boxes.map((b) => {
      const cs = b.participants.map((p) => col(p)).filter((c): c is number => c !== undefined)
      const lo = Math.min(...cs), hi = Math.max(...cs)
      return { x1: xs[lo] - heads[lo] / 2 - 12, y1: boxTop, x2: xs[hi] + heads[hi] / 2 + 12, y2: bottomHead + HEAD_H + 10 }
    }),
  }
}

export function sequenceSize(d: SequenceData) {
  const l = layoutSequence(d)
  return { width: l.width, height: l.height }
}

export const DEFAULT_SEQUENCE_SOURCE = `title: Login
actor User
participant App
participant API as Auth API
database DB
User->>App: Enter email & password
App->>API: POST /login
API->>DB: Find user
DB-->>API: User data
API-->>App: Token
App-->>User: Show dashboard`
