/**
 * Definisi shape flowchart — data murni (tanpa React) supaya bisa dipakai
 * UI, server (deskripsi tool AI) dan export.
 * `paths(w, h)` menghasilkan path SVG dalam koordinat piksel node.
 */
export const SHAPE_KINDS = [
  'terminal', 'process', 'decision', 'io',
  'document', 'multidoc', 'database', 'subroutine', 'manual_input', 'preparation',
  'manual_op', 'delay', 'display', 'connector', 'offpage', 'merge', 'annotation',
] as const
export type ShapeKind = (typeof SHAPE_KINDS)[number]

export type ShapePath = { d: string; fill?: boolean; dashed?: boolean }
export type ShapeDef = {
  label: string
  group: 'basic' | 'advanced'
  width: number
  height: number
  color: string
  defaultLabel: string
  /** padding teks dalam fraksi lebar/tinggi: [atas, kanan, bawah, kiri] */
  inset: [number, number, number, number]
  /** kapan dipakai — juga dikirim ke AI */
  hint: string
  paths: (w: number, h: number) => ShapePath[]
}

const P = 1.5 // setengah tebal stroke agar tidak terpotong
const box = (w: number, h: number) => ({ x0: P, y0: P, x1: w - P, y1: h - P, W: w - 2 * P, H: h - 2 * P, cx: w / 2, cy: h / 2 })
const f = (n: number) => Math.round(n * 10) / 10
const roundRect = (w: number, h: number, r: number) => {
  const { x0, y0, x1, y1 } = box(w, h)
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2)
  return `M${f(x0 + r)} ${f(y0)}H${f(x1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(y0 + r)}V${f(y1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1 - r)} ${f(y1)}H${f(x0 + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0)} ${f(y1 - r)}V${f(y0 + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0 + r)} ${f(y0)}Z`
}
const docPath = (x0: number, y0: number, x1: number, y1: number) => {
  const W = x1 - x0, H = y1 - y0, a = H * 0.1
  return `M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1 - a)}Q${f(x0 + W * 0.75)} ${f(y1 - 3 * a)} ${f(x0 + W / 2)} ${f(y1 - a)}T${f(x0)} ${f(y1 - a)}Z`
}

export const SHAPES: Record<ShapeKind, ShapeDef> = {
  terminal: {
    label: 'Start / End', group: 'basic', width: 160, height: 56, color: '#7c3aed', defaultLabel: 'Start',
    inset: [0.1, 0.12, 0.1, 0.12], hint: 'start or end of the flow',
    paths: (w, h) => [{ d: roundRect(w, h, h / 2), fill: true }],
  },
  process: {
    label: 'Process', group: 'basic', width: 190, height: 72, color: '#3b82f6', defaultLabel: 'Process',
    inset: [0.1, 0.07, 0.1, 0.07], hint: 'an action or step',
    paths: (w, h) => [{ d: roundRect(w, h, 10), fill: true }],
  },
  decision: {
    label: 'Decision', group: 'basic', width: 170, height: 110, color: '#f59e0b', defaultLabel: 'Kondisi?',
    inset: [0.2, 0.22, 0.2, 0.22], hint: 'yes/no question with two labelled outgoing arrows',
    paths: (w, h) => { const { x0, y0, x1, y1, cx, cy } = box(w, h); return [{ d: `M${cx} ${y0}L${x1} ${cy}L${cx} ${y1}L${x0} ${cy}Z`, fill: true }] },
  },
  io: {
    label: 'Input / Output', group: 'basic', width: 200, height: 70, color: '#06b6d4', defaultLabel: 'Input / Output',
    inset: [0.1, 0.14, 0.1, 0.14], hint: 'user input or output shown to the user',
    paths: (w, h) => { const { x0, y0, x1, y1, W } = box(w, h); const k = Math.min(W * 0.16, 30); return [{ d: `M${f(x0 + k)} ${y0}L${x1} ${y0}L${f(x1 - k)} ${y1}L${x0} ${y1}Z`, fill: true }] },
  },
  document: {
    label: 'Document', group: 'advanced', width: 190, height: 84, color: '#3b82f6', defaultLabel: 'Laporan',
    inset: [0.08, 0.07, 0.24, 0.07], hint: 'a document, report, file or printout',
    paths: (w, h) => { const { x0, y0, x1, y1 } = box(w, h); return [{ d: docPath(x0, y0, x1, y1), fill: true }] },
  },
  multidoc: {
    label: 'Multi-document', group: 'advanced', width: 190, height: 92, color: '#3b82f6', defaultLabel: 'Dokumen',
    inset: [0.2, 0.12, 0.24, 0.07], hint: 'several documents or a batch of files',
    paths: (w, h) => {
      const { x0, y0, x1, y1 } = box(w, h); const o = 7
      return [
        { d: `M${x0 + 2 * o} ${y0 + 2 * o}V${y0}H${x1}V${f(y1 - 2 * o - (y1 - y0) * 0.1)}H${x1 - o}`, fill: false },
        { d: `M${x0 + o} ${y0 + 2 * o}V${y0 + o}H${x1 - o}V${f(y1 - o - (y1 - y0) * 0.1)}H${x1 - 2 * o}`, fill: false },
        { d: docPath(x0, y0 + 2 * o, x1 - 2 * o, y1), fill: true },
      ]
    },
  },
  database: {
    label: 'Database', group: 'advanced', width: 140, height: 104, color: '#06b6d4', defaultLabel: 'Database',
    inset: [0.26, 0.08, 0.12, 0.08], hint: 'stored data: database, table, cache',
    paths: (w, h) => {
      const { x0, y0, x1, y1, W, H } = box(w, h); const e = Math.min(H * 0.14, 16); const rx = f(W / 2)
      return [
        { d: `M${x0} ${f(y0 + e)}A${rx} ${f(e)} 0 0 1 ${x1} ${f(y0 + e)}V${f(y1 - e)}A${rx} ${f(e)} 0 0 1 ${x0} ${f(y1 - e)}Z`, fill: true },
        { d: `M${x0} ${f(y0 + e)}A${rx} ${f(e)} 0 0 0 ${x1} ${f(y0 + e)}`, fill: false },
      ]
    },
  },
  subroutine: {
    label: 'Predefined process', group: 'advanced', width: 200, height: 72, color: '#7c3aed', defaultLabel: 'Sub-proses',
    inset: [0.1, 0.1, 0.1, 0.1], hint: 'a predefined process / function call defined elsewhere',
    paths: (w, h) => { const { x0, y0, x1, y1 } = box(w, h); const k = 12; return [{ d: roundRect(w, h, 4), fill: true }, { d: `M${x0 + k} ${y0}V${y1}M${x1 - k} ${y0}V${y1}`, fill: false }] },
  },
  manual_input: {
    label: 'Manual input', group: 'advanced', width: 190, height: 80, color: '#06b6d4', defaultLabel: 'Isi form',
    inset: [0.3, 0.07, 0.1, 0.07], hint: 'data typed in manually by a person (form, keyboard)',
    paths: (w, h) => { const { x0, y0, x1, y1, H } = box(w, h); return [{ d: `M${x0} ${f(y0 + H * 0.3)}L${x1} ${y0}L${x1} ${y1}L${x0} ${y1}Z`, fill: true }] },
  },
  preparation: {
    label: 'Preparation', group: 'advanced', width: 200, height: 70, color: '#ec4899', defaultLabel: 'Inisialisasi',
    inset: [0.1, 0.15, 0.1, 0.15], hint: 'setup / initialisation step, loop preparation',
    paths: (w, h) => { const { x0, y0, x1, y1, W, cy } = box(w, h); const k = Math.min(W * 0.15, 26); return [{ d: `M${f(x0 + k)} ${y0}H${f(x1 - k)}L${x1} ${cy}L${f(x1 - k)} ${y1}H${f(x0 + k)}L${x0} ${cy}Z`, fill: true }] },
  },
  manual_op: {
    label: 'Manual operation', group: 'advanced', width: 190, height: 70, color: '#f59e0b', defaultLabel: 'Cek manual',
    inset: [0.1, 0.16, 0.1, 0.16], hint: 'a step done manually by a person',
    paths: (w, h) => { const { x0, y0, x1, y1, W } = box(w, h); const k = Math.min(W * 0.14, 26); return [{ d: `M${x0} ${y0}H${x1}L${f(x1 - k)} ${y1}H${f(x0 + k)}Z`, fill: true }] },
  },
  delay: {
    label: 'Delay', group: 'advanced', width: 170, height: 70, color: '#f59e0b', defaultLabel: 'Tunggu',
    inset: [0.1, 0.2, 0.1, 0.08], hint: 'waiting / delay / timeout',
    paths: (w, h) => { const { x0, y0, x1, y1, H, W } = box(w, h); const r = Math.min(H / 2, W / 2); return [{ d: `M${x0} ${y0}H${f(x1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1 - r)} ${y1}H${x0}Z`, fill: true }] },
  },
  display: {
    label: 'Display', group: 'advanced', width: 200, height: 70, color: '#10b981', defaultLabel: 'Tampilkan',
    inset: [0.1, 0.12, 0.1, 0.16], hint: 'information displayed on a screen',
    paths: (w, h) => { const { x0, y0, x1, y1, W, H, cy } = box(w, h); const k = Math.min(W * 0.14, 26); const r = Math.min(W * 0.12, H / 2); return [{ d: `M${x0} ${cy}L${f(x0 + k)} ${y0}H${f(x1 - r)}A${f(r)} ${f(H / 2)} 0 0 1 ${f(x1 - r)} ${y1}H${f(x0 + k)}Z`, fill: true }] },
  },
  connector: {
    label: 'On-page connector', group: 'advanced', width: 64, height: 64, color: '#64748b', defaultLabel: 'A',
    inset: [0.15, 0.15, 0.15, 0.15], hint: 'jump point to continue the flow elsewhere on the same page (label with a letter)',
    paths: (w, h) => { const { x0, x1, W, H, cy } = box(w, h); return [{ d: `M${x0} ${cy}A${f(W / 2)} ${f(H / 2)} 0 1 1 ${x1} ${cy}A${f(W / 2)} ${f(H / 2)} 0 1 1 ${x0} ${cy}Z`, fill: true }] },
  },
  offpage: {
    label: 'Off-page connector', group: 'advanced', width: 90, height: 84, color: '#64748b', defaultLabel: 'Hal. 2',
    inset: [0.1, 0.1, 0.38, 0.1], hint: 'continues on another page/diagram',
    paths: (w, h) => { const { x0, y0, x1, y1, H, cx } = box(w, h); return [{ d: `M${x0} ${y0}H${x1}V${f(y0 + H * 0.6)}L${cx} ${y1}L${x0} ${f(y0 + H * 0.6)}Z`, fill: true }] },
  },
  merge: {
    label: 'Merge', group: 'advanced', width: 130, height: 96, color: '#ec4899', defaultLabel: 'Gabung',
    inset: [0.08, 0.22, 0.48, 0.22], hint: 'several flows merge into one',
    paths: (w, h) => { const { x0, y0, x1, y1, cx } = box(w, h); return [{ d: `M${x0} ${y0}H${x1}L${cx} ${y1}Z`, fill: true }] },
  },
  annotation: {
    label: 'Annotation', group: 'advanced', width: 200, height: 70, color: '#64748b', defaultLabel: 'Catatan / komentar',
    inset: [0.1, 0.04, 0.1, 0.12], hint: 'a comment explaining a nearby step (connect with a dashed arrow, no arrowhead)',
    paths: (w, h) => { const { x0, y0, y1 } = box(w, h); return [{ d: `M${x0 + 16} ${y0}H${x0}V${y1}H${x0 + 16}`, fill: false }] },
  },
}

export const SHAPE_HINTS = SHAPE_KINDS.map((k) => `${k} = ${SHAPES[k].hint}`).join('; ')
