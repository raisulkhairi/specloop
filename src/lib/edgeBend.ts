/**
 * Geser segmen garis siku secara manual (seperti draw.io): user menyeret segmen tegak lurus terhadap arahnya.
 * Hasilnya disimpan sebagai titik belok absolut (`waypoints`, tanpa titik ujung). Titik ujung tetap dari router
 * (sisi & port bisa berubah saat node digeser) dan disambungkan ke waypoints secara ortogonal.
 * Murni (tanpa React/DOM) supaya bisa diuji.
 */
import type { Pt, Side } from './router'

/** panjang potongan pendek yang keluar tegak lurus dari port sebelum garis berbelok */
const STUB = 20
/** segmen lebih pendek dari ini tidak diberi pegangan */
export const MIN_HANDLE_SEG = 24

const horizontal = (a: Pt, b: Pt) => Math.abs(a.y - b.y) < 0.5
const vertical = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < 0.5
const round = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) })

export type SegmentHandle = { index: number; mid: Pt; axis: 'x' | 'y' }

/** Segmen yang bisa digeser: ortogonal & cukup panjang. axis = sumbu geser ('y' untuk segmen mendatar). */
export function segmentHandles(pts: Pt[]): SegmentHandle[] {
  const out: SegmentHandle[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]
    const h = horizontal(a, b), v = vertical(a, b)
    if (h === v) continue // diagonal atau titik ganda
    if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_HANDLE_SEG) continue
    out.push({ index: i, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, axis: h ? 'y' : 'x' })
  }
  return out
}

/** titik di segmen a→b sejauh `d` dari a (maks. sepertiga panjang segmen) */
const along = (a: Pt, b: Pt, d: number): Pt => {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const t = Math.min(d, len / 3) / len
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/**
 * Geser segmen ke-`index` dari polyline `pts` (termasuk titik ujung) sejauh `delta` pada sumbu tegak lurusnya.
 * Segmen yang menempel ke port diberi potongan pendek dulu supaya ujung panah tetap di port-nya.
 * Mengembalikan waypoints baru (tanpa titik ujung).
 */
export function moveSegment(pts: Pt[], index: number, delta: number): Pt[] {
  const a = pts[index], b = pts[index + 1]
  if (!a || !b) return pts.slice(1, -1).map(round)
  const axis: 'x' | 'y' = horizontal(a, b) ? 'y' : 'x'
  const p = pts.map((q) => ({ ...q }))
  let k = index
  if (k === 0) {
    const s = along(p[0], p[1], STUB)
    p.splice(1, 0, s, { ...s })
    k = 2
  }
  if (k + 1 === p.length - 1) {
    const s = along(p[p.length - 1], p[p.length - 2], STUB)
    p.splice(p.length - 1, 0, s, { ...s })
  }
  p[k][axis] += delta
  p[k + 1][axis] += delta
  return simplifyOrtho(p).slice(1, -1).map(round)
}

/** hapus titik ganda & titik di tengah garis lurus */
function simplifyOrtho(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const q of pts) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.x - q.x) < 0.5 && Math.abs(last.y - q.y) < 0.5) continue
    out.push(q)
    while (out.length >= 3) {
      const [x, y, z] = out.slice(-3)
      if (!((vertical(x, y) && vertical(y, z)) || (horizontal(x, y) && horizontal(y, z)))) break
      out.splice(out.length - 2, 1)
    }
  }
  return out
}

const isHoriz = (s: Side) => s === 'left' || s === 'right'
/** sudut penghubung a→b; hFirst = mendatar dulu baru tegak */
const corner = (a: Pt, b: Pt, hFirst: boolean): Pt[] =>
  horizontal(a, b) || vertical(a, b) ? [] : [hFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y }]

/**
 * Polyline lengkap dari port sumber `ps` (sisi `ss`) melalui `waypoints` ke port tujuan `pt` (sisi `ts`).
 * Bila port bergeser (node digeser) sehingga tidak lurus lagi dengan waypoint, disisipkan sudut supaya tetap siku.
 */
export function manualPoints(ps: Pt, ss: Side, waypoints: Pt[], pt: Pt, ts: Side): Pt[] {
  if (!waypoints.length) return [ps, ...corner(ps, pt, isHoriz(ss)), pt]
  const first = waypoints[0], last = waypoints[waypoints.length - 1]
  return simplifyOrtho([ps, ...corner(ps, first, isHoriz(ss)), ...waypoints, ...corner(last, pt, !isHoriz(ts)), pt])
}
