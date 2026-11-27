import { create } from 'zustand'
import { buildSteps, presentationState, type PresState, type Step } from '../lib/presentation'
import { useDocStore } from './useDocStore'
import type { AppNode } from '../types'

type State = {
  active: boolean
  steps: Step[]
  index: number
  playing: boolean
  /** kamera mengikuti langkah aktif */
  follow: boolean
  nodeState: Map<string, PresState>
  edgeState: Map<string, PresState>
  /** mulai presentasi (dari node terpilih bila ada). false bila tidak ada alur untuk ditampilkan. */
  start: () => boolean
  stop: () => void
  go: (i: number) => void
  next: () => void
  prev: () => void
  setPlaying: (p: boolean) => void
  setFollow: (f: boolean) => void
}

const empty = { nodeState: new Map<string, PresState>(), edgeState: new Map<string, PresState>() }

/** Status presentasi — terpisah dari dokumen supaya undo/autosave tidak tersentuh. */
export const usePresentation = create<State>()((set, get) => ({
  active: false,
  steps: [],
  index: 0,
  playing: false,
  follow: true,
  ...empty,
  start: () => {
    const doc = useDocStore.getState()
    const selected = doc.nodes.filter((n) => n.selected)
    const steps = buildSteps(doc.nodes, doc.edges, selected.length === 1 ? selected[0].id : undefined)
    if (!steps.length) return false
    // kosongkan seleksi supaya toolbar node tidak tampil selama presentasi
    doc.setGraph(doc.nodes.map((n) => (n.selected ? ({ ...n, selected: false } as AppNode) : n)), doc.edges.map((e) => (e.selected ? { ...e, selected: false } : e)))
    const s = presentationState(steps, 0)
    set({ active: true, steps, index: 0, playing: false, nodeState: s.nodes, edgeState: s.edges })
    return true
  },
  stop: () => set({ active: false, playing: false, steps: [], index: 0, ...empty }),
  go: (i) => {
    const { steps } = get()
    const index = Math.max(0, Math.min(steps.length - 1, i))
    const s = presentationState(steps, index)
    set({ index, nodeState: s.nodes, edgeState: s.edges, ...(index === steps.length - 1 ? { playing: false } : {}) })
  },
  next: () => get().go(get().index + 1),
  prev: () => get().go(get().index - 1),
  setPlaying: (playing) => {
    // play di langkah terakhir → mulai lagi dari awal
    if (playing && get().index >= get().steps.length - 1) get().go(0)
    set({ playing })
  },
  setFollow: (follow) => set({ follow }),
}))

/** Langkah pesan sequence yang aktif untuk node ini (null bila node tidak sedang dipresentasikan). */
export const usePresentedMessage = (nodeId: string) =>
  usePresentation((s) => {
    if (!s.active) return null
    const cur = s.steps[s.index]
    if (cur?.nodeId === nodeId && cur.msg !== undefined) return cur.msg
    // sudah lewat → semua pesan tampil; belum sampai → semua samar
    return s.nodeState.get(nodeId) === 'past' ? Infinity : -Infinity
  })

/** Response API contract yang sedang dilalui alur presentasi untuk node ini (null bila tidak ada). */
export const usePresentedResponse = (nodeId: string) =>
  usePresentation((s) => {
    if (!s.active) return null
    const r = s.steps[s.index]?.response
    return r?.nodeId === nodeId ? r.resId : null
  })
