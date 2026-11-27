/**
 * Integritas referensi antar node: setiap id yang disimpan di data node lain harus menunjuk ke node yang ada.
 * - anggota frame (`members`) & lajur swimlane (`lanes[].members`): tanpa id hilang, tanpa duplikat, tanpa diri sendiri
 * - edge: kedua ujungnya ada
 * - komentar: `target` menunjuk node yang ada
 * Murni (tanpa React/store); mengembalikan array yang SAMA bila tidak ada yang berubah supaya tidak memicu render.
 */
import type { AppEdge, AppNode } from '../types'
import { isContainer, ungroup } from './frames'

/** Daftar id bersih: hanya id yang ada, unik, dan bukan container itu sendiri. `null` bila tidak berubah. */
function cleanIds(list: string[], ids: Set<string>, self: string): string[] | null {
  const seen = new Set<string>()
  const out = list.filter((m) => m !== self && ids.has(m) && !seen.has(m) && !!seen.add(m))
  return out.length === list.length ? null : out
}

export function pruneRefs(nodes: AppNode[], edges: AppEdge[]): { nodes: AppNode[]; edges: AppEdge[] } {
  const ids = new Set(nodes.map((n) => n.id))
  let nodesChanged = false
  const nextNodes = nodes.map((n) => {
    if (n.type === 'frame') {
      const members = cleanIds(n.data.members, ids, n.id)
      if (!members) return n
      nodesChanged = true
      return { ...n, data: { ...n.data, members } }
    }
    if (n.type === 'swimlane') {
      let changed = false
      // satu node hanya boleh berada di satu lajur pool ini (lajur pertama menang)
      const taken = new Set<string>()
      const lanes = n.data.lanes.map((l) => {
        const kept = l.members.filter((m) => m !== n.id && ids.has(m) && !taken.has(m) && !!taken.add(m))
        if (kept.length === l.members.length) return l
        changed = true
        return { ...l, members: kept }
      })
      if (!changed) return n
      nodesChanged = true
      return { ...n, data: { ...n.data, lanes } }
    }
    if (n.type === 'comment' && n.data.target && !ids.has(n.data.target)) {
      nodesChanged = true
      const { target: _gone, ...data } = n.data
      return { ...n, data }
    }
    return n
  })
  const nextEdges = edges.filter((e) => ids.has(e.source) && ids.has(e.target))
  return {
    nodes: nodesChanged ? (nextNodes as AppNode[]) : nodes,
    edges: nextEdges.length === edges.length ? edges : nextEdges,
  }
}

/**
 * Hapus node beserta semua referensi ke node itu. Container (frame/swimlane) dihapus tanpa isinya:
 * anggotanya pindah ke container induk (atau jadi lepas), seperti Ctrl+Shift+G.
 */
export function removeNodes(nodes: AppNode[], edges: AppEdge[], removeIds: Iterable<string>): { nodes: AppNode[]; edges: AppEdge[] } {
  const drop = new Set(removeIds)
  const containers = nodes.filter((n) => drop.has(n.id) && isContainer(n)).map((n) => n.id)
  const rehomed = containers.length ? ungroup(nodes, containers) : nodes
  return pruneRefs(rehomed.filter((n) => !drop.has(n.id)), edges)
}
