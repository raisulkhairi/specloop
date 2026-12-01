import { describe, expect, it } from 'vitest'
import {
  insertMessage, layoutSequence, messageNumbers, moveMessage, parseSequence, removeMessage, removeParticipant,
  serializeSequence, setActivationMode, type SequenceData,
} from './sequence.ts'

const parse = (src: string): SequenceData => {
  const r = parseSequence(src)
  if (!r.ok) throw new Error(`line ${r.line}: ${r.error}`)
  return r.data
}
/** compact fragment shape for comparison */
const frags = (d: SequenceData) => d.fragments.map((f) => [f.kind, f.start, f.end, f.elses.map((e) => e.at)])
const roundTrip = (src: string) => {
  const once = serializeSequence(parse(src))
  expect(serializeSequence(parse(once))).toBe(once)
  return once
}

const CHECKOUT = `sequenceDiagram
title: Checkout
autonumber
actor User
participant API as API Gateway
database DB
User->>API: POST /checkout
loop each item
  API->>DB: check stock
  alt in stock
    DB-->>API: ok
  else out of stock
    DB-->>API: empty
    API->>API: write log
  end
end
API-)Queue: publish
API-->>User: 200 OK`

describe('parseSequence', () => {
  it('reads participants, aliases, kinds, and implicit participants', () => {
    const d = parse(CHECKOUT)
    expect(d.title).toBe('Checkout')
    expect(d.autonumber).toBe(true)
    expect(d.participants).toEqual([
      { id: 'User', label: 'User', kind: 'actor' },
      { id: 'API', label: 'API Gateway', kind: 'participant' },
      { id: 'DB', label: 'DB', kind: 'database' },
      { id: 'Queue', label: 'Queue', kind: 'participant' },
    ])
  })

  it('maps arrow kinds', () => {
    const d = parse('A->>B: a\nA-)B: b\nB-->>A: c\nA->B: d\nB-->A: e\nB--)A: f')
    expect(d.messages.map((m) => m.kind)).toEqual(['sync', 'async', 'reply', 'sync', 'reply', 'reply'])
  })

  it('builds nested fragments with else', () => {
    expect(frags(parse(CHECKOUT))).toEqual([['loop', 1, 4, []], ['alt', 2, 4, [3]]])
  })

  it('supports critical/break as opt and ignores comments & rect', () => {
    const d = parse('%% comment\nrect rgb(0,0,0)\nA->>B: x %% tail\nend\nbreak failed\nB-->>A: y\nend')
    expect(d.messages.map((m) => m.label)).toEqual(['x', 'y'])
    expect(d.fragments).toMatchObject([{ kind: 'opt', label: 'break: failed', start: 1, end: 1 }])
  })

  it.each([
    ['A->>B: x\nend', 2, /without an opening block/],
    ['loop x\nA->>B: y', 2, /not closed/],
    ['foo bar baz', 1, /Unrecognized/],
    ['My App->>B: x', 1, /must not contain spaces/],
    ['else x', 1, /outside an/],
    ['create participant B', 1, /must be followed by a message/],
    ['participant B\ncreate participant B\nA->>B: x', 2, /already exists/],
    ['create participant C\nA->>B: x', 2, /must involve C/],
    ['note left of A,B: x', 1, /only applies to one/],
    ['', 1, /Empty diagram/],
  ])('error with line number: %j', (src, line, msg) => {
    const r = parseSequence(src)
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.line).toBe(line); expect(r.error).toMatch(msg) }
  })
})

describe('note', () => {
  it('reads all placements and <br>', () => {
    const d = parse('participant A\nparticipant B\nnote over A: one\nnote over A,B: two<br>lines\nnote left of A: left\nnote right of B: right')
    expect(d.messages.map((m) => [m.kind, m.placement, m.from, m.to, m.label])).toEqual([
      ['note', 'over', 'A', 'A', 'one'],
      ['note', 'over', 'A', 'B', 'two\nlines'],
      ['note', 'left', 'A', 'A', 'left'],
      ['note', 'right', 'B', 'B', 'right'],
    ])
  })

  it('is not numbered', () => {
    const d = parse('autonumber\nA->>B: x\nnote over A: n\nB-->>A: y')
    expect(messageNumbers(d)).toEqual([1, null, 2])
  })

  it('round-trips, including notes inside a fragment', () => {
    const out = roundTrip('A->>B: x\nalt ok\n  note over A,B: two<br>lines\nelse failed\n  note right of B: right\nend')
    expect(out).toContain('note over A,B: two<br>lines')
    expect(frags(parse(out))).toEqual([['alt', 1, 2, [2]]])
  })
})

describe('activation', () => {
  it('defaults to auto', () => {
    expect(parse('A->>B: x').activation).toBe('auto')
  })

  it('+/- and activate/deactivate switch to manual mode', () => {
    const d = parse('A->>+B: x\nB->>C: y\nactivate C\nC-->>B: z\ndeactivate C\nB-->>-A: w')
    expect(d.activation).toBe('manual')
    expect(d.messages.map((m) => [m.activate ?? [], m.deactivate ?? []])).toEqual([[['B'], []], [['C'], []], [[], ['C']], [[], ['B']]])
  })

  it('round-trips manual mode', () => {
    const out = roundTrip('A->>+B: x\nB->>C: y\nactivate C\nC-->>B: z\ndeactivate C\nB-->>-A: w')
    expect(out).toContain('A->>+B: x')
    expect(out).toContain('B-->>-A: w')
  })

  it('auto layout: sync activates, reply ends', () => {
    const l = layoutSequence(parse('A->>B: x\nB-->>A: y'))
    expect(l.activations).toHaveLength(1)
    const [a] = l.activations
    expect(a.col).toBe(1)
    expect(a.y1).toBeLessThan(l.rows[0].y)
    expect(a.y2).toBeGreaterThan(l.rows[1].y)
  })

  it('manual layout draws only explicit activations', () => {
    expect(layoutSequence(parse('A->>B: x\nB-->>A: y\nactivate A')).activations.map((a) => a.col)).toEqual([0])
  })

  it('an else branch in alt restores the initial activation', () => {
    const l = layoutSequence(parse('A->>B: req\nalt ok\n  B-->>A: 200\nelse failed\n  B-->>A: 401\nend'))
    // bar B: one closed by the first reply, one reopened in the else branch and closed by the second reply
    expect(l.activations.filter((a) => a.col === 1)).toHaveLength(2)
  })

  it('setActivationMode auto → manual preserves the rendering', () => {
    const d = parse('A->>B: x\nB->>C: y\nC-->>B: z\nB-->>A: w')
    const before = layoutSequence(d).activations
    const manual = setActivationMode(d, 'manual')
    expect(manual.activation).toBe('manual')
    expect(layoutSequence(manual).activations).toEqual(before)
    expect(setActivationMode(manual, 'auto').messages.every((m) => !m.activate && !m.deactivate)).toBe(true)
  })
})

describe('box', () => {
  it('groups participants with a color and label', () => {
    const d = parse('box Aqua Frontend\n  actor U\n  participant Web\nend\nbox #ff0000\n  participant API\nend\nbox Backend only\n  database DB\nend\nU->>Web: x')
    expect(d.boxes!.map((b) => [b.color, b.label, b.participants])).toEqual([
      ['Aqua', 'Frontend', ['U', 'Web']],
      ['#ff0000', '', ['API']],
      ['', 'Backend only', ['DB']],
    ])
  })

  it('rgb() and round-trip', () => {
    const out = roundTrip('box rgb(10, 20, 30) Group A\nparticipant A\nend\nparticipant B\nA->>B: x')
    expect(parse(out).boxes).toMatchObject([{ color: 'rgb(10, 20, 30)', label: 'Group A', participants: ['A'] }])
  })

  it('is not allowed inside a fragment', () => {
    const r = parseSequence('loop x\nbox G\nparticipant A\nend\nend')
    expect(r.ok).toBe(false)
  })

  it('layout covers the headers of all its members', () => {
    const l = layoutSequence(parse('box G\nparticipant A\nparticipant B\nend\nparticipant C\nA->>C: x'))
    const [b] = l.boxes
    expect(b.x1).toBeLessThan(l.cols[0].x - l.cols[0].w / 2)
    expect(b.x2).toBeGreaterThan(l.cols[1].x + l.cols[1].w / 2)
    expect(b.x2).toBeLessThan(l.cols[2].x - l.cols[2].w / 2)
  })
})

describe('create / destroy', () => {
  const SRC = 'participant A\nA->>B: hello\ncreate participant C as Worker\nA->>C: create\nC-->>A: ready\ndestroy C\nA-xC: stop'.replace('-x', '->>')

  it('attaches to the next message', () => {
    const d = parse(SRC)
    expect(d.messages[1].creates).toBe('C')
    expect(d.messages[3].destroys).toBe('C')
    expect(d.participants.find((p) => p.id === 'C')!.label).toBe('Worker')
  })

  it('round-trip: create is not declared in the header', () => {
    const out = roundTrip(SRC)
    const lines = out.split('\n')
    expect(lines.indexOf('create participant C as Worker')).toBe(lines.indexOf('A->>C: create') - 1)
    expect(lines.indexOf('destroy C')).toBe(lines.indexOf('A->>C: stop') - 1)
  })

  it('layout: header appears at the creating row, lifeline ends with an X', () => {
    const l = layoutSequence(parse(SRC))
    const c = 2
    expect(l.heads[c].y).toBeGreaterThan(l.heads[0].y)
    expect(l.heads[c].y).toBeLessThan(l.rows[1].y)
    expect(l.lifelines[c]).toMatchObject({ destroyed: true, y2: l.rows[3].y })
    expect(l.bottomHeads.map((h) => h.col)).toEqual([0, 1])
    // the creating arrow stops at the header edge, not at the lifeline
    expect(l.rows[1].x2).toBeLessThan(l.cols[c].x)
  })
})

describe('edit operations', () => {
  const base = () => parse(CHECKOUT)

  it('removeMessage shifts fragments and drops invalid elses', () => {
    expect(frags(removeMessage(base(), 1))).toEqual([['loop', 1, 3, []], ['alt', 1, 3, [2]]])
    expect(frags(removeMessage(base(), 0))).toEqual([['loop', 0, 3, []], ['alt', 1, 3, [2]]])
  })

  it('removeMessage drops fragments that become empty', () => {
    const d = parse('A->>B: x\nopt y\n  B-->>A: z\nend')
    expect(removeMessage(d, 1).fragments).toEqual([])
  })

  it('insertMessage after the end of a fragment lands outside the fragment', () => {
    const m = { id: 'x', from: 'User', to: 'API', label: 'hi', kind: 'sync' as const }
    expect(frags(insertMessage(base(), 5, m))).toEqual([['loop', 1, 4, []], ['alt', 2, 4, [3]]])
    expect(frags(insertMessage(base(), 0, m))).toEqual([['loop', 2, 5, []], ['alt', 3, 5, [4]]])
    expect(frags(insertMessage(base(), 4, m))).toEqual([['loop', 1, 5, []], ['alt', 2, 5, [3]]])
  })

  it('moveMessage swaps steps and ignores out-of-range moves', () => {
    const d = base()
    expect(moveMessage(d, 0, 1).messages.map((m) => m.label).slice(0, 2)).toEqual(['check stock', 'POST /checkout'])
    expect(moveMessage(d, 0, -1)).toBe(d)
  })

  it('removeParticipant removes messages, boxes, and activation references', () => {
    const d = parse('box G\nparticipant A\nparticipant C\nend\nA->>+B: x\nB->>C: y\nactivate C\nB-->>-A: z')
    const out = removeParticipant(d, 'C')
    expect(out.messages.map((m) => m.label)).toEqual(['x', 'z'])
    expect(out.boxes).toMatchObject([{ participants: ['A'] }])
    expect(out.messages.some((m) => m.activate?.includes('C'))).toBe(false)
  })
})

describe('serializeSequence', () => {
  it('round-trip of a complex diagram is stable', () => {
    const out = roundTrip(CHECKOUT)
    expect(out).toContain('participant API as API Gateway')
    expect(out).toContain('    API->>API: write log')
  })

  it('is compatible with old data without activation/boxes', () => {
    const { activation: _a, boxes: _b, ...old } = parse('A->>B: x')
    expect(() => layoutSequence(old)).not.toThrow()
    expect(serializeSequence(old)).toBe('sequenceDiagram\nparticipant A\nparticipant B\nA->>B: x')
  })
})
