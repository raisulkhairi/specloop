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
/** bentuk ringkas fragment untuk dibandingkan */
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
loop tiap item
  API->>DB: cek stok
  alt ada
    DB-->>API: ok
  else habis
    DB-->>API: kosong
    API->>API: catat log
  end
end
API-)Queue: publish
API-->>User: 200 OK`

describe('parseSequence', () => {
  it('membaca participant, alias, jenis, dan participant implisit', () => {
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

  it('memetakan jenis panah', () => {
    const d = parse('A->>B: a\nA-)B: b\nB-->>A: c\nA->B: d\nB-->A: e\nB--)A: f')
    expect(d.messages.map((m) => m.kind)).toEqual(['sync', 'async', 'reply', 'sync', 'reply', 'reply'])
  })

  it('membuat fragment bersarang dengan else', () => {
    expect(frags(parse(CHECKOUT))).toEqual([['loop', 1, 4, []], ['alt', 2, 4, [3]]])
  })

  it('mendukung critical/break sebagai opt dan mengabaikan komentar & rect', () => {
    const d = parse('%% komentar\nrect rgb(0,0,0)\nA->>B: x %% ekor\nend\nbreak gagal\nB-->>A: y\nend')
    expect(d.messages.map((m) => m.label)).toEqual(['x', 'y'])
    expect(d.fragments).toMatchObject([{ kind: 'opt', label: 'break: gagal', start: 1, end: 1 }])
  })

  it.each([
    ['A->>B: x\nend', 2, /tanpa pembuka/],
    ['loop x\nA->>B: y', 2, /belum ditutup/],
    ['foo bar baz', 1, /tidak dikenali/],
    ['My App->>B: x', 1, /berspasi/],
    ['else x', 1, /di luar blok/],
    ['create participant B', 1, /harus diikuti pesan/],
    ['participant B\ncreate participant B\nA->>B: x', 2, /sudah ada/],
    ['create participant C\nA->>B: x', 2, /harus melibatkan C/],
    ['note left of A,B: x', 1, /hanya untuk satu/],
    ['', 1, /kosong/],
  ])('error bernomor baris: %j', (src, line, msg) => {
    const r = parseSequence(src)
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.line).toBe(line); expect(r.error).toMatch(msg) }
  })
})

describe('note', () => {
  it('membaca semua posisi dan <br>', () => {
    const d = parse('participant A\nparticipant B\nnote over A: satu\nnote over A,B: dua<br>baris\nnote left of A: kiri\nnote right of B: kanan')
    expect(d.messages.map((m) => [m.kind, m.placement, m.from, m.to, m.label])).toEqual([
      ['note', 'over', 'A', 'A', 'satu'],
      ['note', 'over', 'A', 'B', 'dua\nbaris'],
      ['note', 'left', 'A', 'A', 'kiri'],
      ['note', 'right', 'B', 'B', 'kanan'],
    ])
  })

  it('tidak ikut dinomori', () => {
    const d = parse('autonumber\nA->>B: x\nnote over A: n\nB-->>A: y')
    expect(messageNumbers(d)).toEqual([1, null, 2])
  })

  it('round-trip, termasuk note di dalam fragment', () => {
    const out = roundTrip('A->>B: x\nalt ok\n  note over A,B: dua<br>baris\nelse gagal\n  note right of B: kanan\nend')
    expect(out).toContain('note over A,B: dua<br>baris')
    expect(frags(parse(out))).toEqual([['alt', 1, 2, [2]]])
  })
})

describe('activation', () => {
  it('default otomatis', () => {
    expect(parse('A->>B: x').activation).toBe('auto')
  })

  it('+/- dan activate/deactivate membuat mode manual', () => {
    const d = parse('A->>+B: x\nB->>C: y\nactivate C\nC-->>B: z\ndeactivate C\nB-->>-A: w')
    expect(d.activation).toBe('manual')
    expect(d.messages.map((m) => [m.activate ?? [], m.deactivate ?? []])).toEqual([[['B'], []], [['C'], []], [[], ['C']], [[], ['B']]])
  })

  it('round-trip mode manual', () => {
    const out = roundTrip('A->>+B: x\nB->>C: y\nactivate C\nC-->>B: z\ndeactivate C\nB-->>-A: w')
    expect(out).toContain('A->>+B: x')
    expect(out).toContain('B-->>-A: w')
  })

  it('layout otomatis: sync mengaktifkan, reply mengakhiri', () => {
    const l = layoutSequence(parse('A->>B: x\nB-->>A: y'))
    expect(l.activations).toHaveLength(1)
    const [a] = l.activations
    expect(a.col).toBe(1)
    expect(a.y1).toBeLessThan(l.rows[0].y)
    expect(a.y2).toBeGreaterThan(l.rows[1].y)
  })

  it('layout manual hanya menggambar activation eksplisit', () => {
    expect(layoutSequence(parse('A->>B: x\nB-->>A: y\nactivate A')).activations.map((a) => a.col)).toEqual([0])
  })

  it('cabang else pada alt mengembalikan activation awal', () => {
    const l = layoutSequence(parse('A->>B: req\nalt ok\n  B-->>A: 200\nelse gagal\n  B-->>A: 401\nend'))
    // bar B: satu ditutup oleh reply pertama, satu dibuka lagi di cabang else lalu ditutup reply kedua
    expect(l.activations.filter((a) => a.col === 1)).toHaveLength(2)
  })

  it('setActivationMode auto → manual mempertahankan tampilan', () => {
    const d = parse('A->>B: x\nB->>C: y\nC-->>B: z\nB-->>A: w')
    const before = layoutSequence(d).activations
    const manual = setActivationMode(d, 'manual')
    expect(manual.activation).toBe('manual')
    expect(layoutSequence(manual).activations).toEqual(before)
    expect(setActivationMode(manual, 'auto').messages.every((m) => !m.activate && !m.deactivate)).toBe(true)
  })
})

describe('box', () => {
  it('mengelompokkan participant dengan warna dan label', () => {
    const d = parse('box Aqua Frontend\n  actor U\n  participant Web\nend\nbox #ff0000\n  participant API\nend\nbox Backend saja\n  database DB\nend\nU->>Web: x')
    expect(d.boxes!.map((b) => [b.color, b.label, b.participants])).toEqual([
      ['Aqua', 'Frontend', ['U', 'Web']],
      ['#ff0000', '', ['API']],
      ['', 'Backend saja', ['DB']],
    ])
  })

  it('rgb() dan round-trip', () => {
    const out = roundTrip('box rgb(10, 20, 30) Grup A\nparticipant A\nend\nparticipant B\nA->>B: x')
    expect(parse(out).boxes).toMatchObject([{ color: 'rgb(10, 20, 30)', label: 'Grup A', participants: ['A'] }])
  })

  it('tidak boleh di dalam fragment', () => {
    const r = parseSequence('loop x\nbox G\nparticipant A\nend\nend')
    expect(r.ok).toBe(false)
  })

  it('layout menutupi header semua anggotanya', () => {
    const l = layoutSequence(parse('box G\nparticipant A\nparticipant B\nend\nparticipant C\nA->>C: x'))
    const [b] = l.boxes
    expect(b.x1).toBeLessThan(l.cols[0].x - l.cols[0].w / 2)
    expect(b.x2).toBeGreaterThan(l.cols[1].x + l.cols[1].w / 2)
    expect(b.x2).toBeLessThan(l.cols[2].x - l.cols[2].w / 2)
  })
})

describe('create / destroy', () => {
  const SRC = 'participant A\nA->>B: halo\ncreate participant C as Worker\nA->>C: buat\nC-->>A: siap\ndestroy C\nA-xC: stop'.replace('-x', '->>')

  it('menempel ke pesan berikutnya', () => {
    const d = parse(SRC)
    expect(d.messages[1].creates).toBe('C')
    expect(d.messages[3].destroys).toBe('C')
    expect(d.participants.find((p) => p.id === 'C')!.label).toBe('Worker')
  })

  it('round-trip: create tidak dideklarasikan di header', () => {
    const out = roundTrip(SRC)
    const lines = out.split('\n')
    expect(lines.indexOf('create participant C as Worker')).toBe(lines.indexOf('A->>C: buat') - 1)
    expect(lines.indexOf('destroy C')).toBe(lines.indexOf('A->>C: stop') - 1)
  })

  it('layout: header muncul di baris pembuat, lifeline berakhir dengan X', () => {
    const l = layoutSequence(parse(SRC))
    const c = 2
    expect(l.heads[c].y).toBeGreaterThan(l.heads[0].y)
    expect(l.heads[c].y).toBeLessThan(l.rows[1].y)
    expect(l.lifelines[c]).toMatchObject({ destroyed: true, y2: l.rows[3].y })
    expect(l.bottomHeads.map((h) => h.col)).toEqual([0, 1])
    // panah pembuat berhenti di tepi header, bukan di lifeline
    expect(l.rows[1].x2).toBeLessThan(l.cols[c].x)
  })
})

describe('operasi edit', () => {
  const base = () => parse(CHECKOUT)

  it('removeMessage menggeser fragment dan membuang else yang tidak valid', () => {
    expect(frags(removeMessage(base(), 1))).toEqual([['loop', 1, 3, []], ['alt', 1, 3, [2]]])
    expect(frags(removeMessage(base(), 0))).toEqual([['loop', 0, 3, []], ['alt', 1, 3, [2]]])
  })

  it('removeMessage membuang fragment yang jadi kosong', () => {
    const d = parse('A->>B: x\nopt y\n  B-->>A: z\nend')
    expect(removeMessage(d, 1).fragments).toEqual([])
  })

  it('insertMessage setelah akhir fragment berada di luar fragment', () => {
    const m = { id: 'x', from: 'User', to: 'API', label: 'hi', kind: 'sync' as const }
    expect(frags(insertMessage(base(), 5, m))).toEqual([['loop', 1, 4, []], ['alt', 2, 4, [3]]])
    expect(frags(insertMessage(base(), 0, m))).toEqual([['loop', 2, 5, []], ['alt', 3, 5, [4]]])
    expect(frags(insertMessage(base(), 4, m))).toEqual([['loop', 1, 5, []], ['alt', 2, 5, [3]]])
  })

  it('moveMessage menukar langkah dan mengabaikan batas', () => {
    const d = base()
    expect(moveMessage(d, 0, 1).messages.map((m) => m.label).slice(0, 2)).toEqual(['cek stok', 'POST /checkout'])
    expect(moveMessage(d, 0, -1)).toBe(d)
  })

  it('removeParticipant menghapus pesan, box, dan referensi activation', () => {
    const d = parse('box G\nparticipant A\nparticipant C\nend\nA->>+B: x\nB->>C: y\nactivate C\nB-->>-A: z')
    const out = removeParticipant(d, 'C')
    expect(out.messages.map((m) => m.label)).toEqual(['x', 'z'])
    expect(out.boxes).toMatchObject([{ participants: ['A'] }])
    expect(out.messages.some((m) => m.activate?.includes('C'))).toBe(false)
  })
})

describe('serializeSequence', () => {
  it('round-trip diagram kompleks stabil', () => {
    const out = roundTrip(CHECKOUT)
    expect(out).toContain('participant API as API Gateway')
    expect(out).toContain('    API->>API: catat log')
  })

  it('kompatibel dengan data lama tanpa activation/boxes', () => {
    const { activation: _a, boxes: _b, ...old } = parse('A->>B: x')
    expect(() => layoutSequence(old)).not.toThrow()
    expect(serializeSequence(old)).toBe('sequenceDiagram\nparticipant A\nparticipant B\nA->>B: x')
  })
})
