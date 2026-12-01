import { create } from 'zustand'
import { buildSteps, presentationState, type PresState, type Step } from '../lib/presentation'
import { useDocStore } from './useDocStore'
import type { AppNode } from '../types'

type State = {
  active: boolean
  steps: Step[]
  index: number
  playing: boolean
  /** the camera follows the active step */
  follow: boolean
  nodeState: Map<string, PresState>
  edgeState: Map<string, PresState>
  /** start the presentation (from the selected node if any). false if there is no flow to show. */
  start: () => boolean
  stop: () => void
  go: (i: number) => void
  next: () => void
  prev: () => void
  setPlaying: (p: boolean) => void
  setFollow: (f: boolean) => void
}

const empty = { nodeState: new Map<string, PresState>(), edgeState: new Map<string, PresState>() }

/** Presentation state — kept separate from the document so undo/autosave are not touched. */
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
    // clear the selection so the node toolbar doesn't show during the presentation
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
    // play on the last step → start over from the beginning
    if (playing && get().index >= get().steps.length - 1) get().go(0)
    set({ playing })
  },
  setFollow: (follow) => set({ follow }),
}))

/** Active sequence message step for this node (null if the node is not being presented). */
export const usePresentedMessage = (nodeId: string) =>
  usePresentation((s) => {
    if (!s.active) return null
    const cur = s.steps[s.index]
    if (cur?.nodeId === nodeId && cur.msg !== undefined) return cur.msg
    // already passed → all messages shown; not reached yet → all dimmed
    return s.nodeState.get(nodeId) === 'past' ? Infinity : -Infinity
  })

/** API contract response the presentation flow is currently passing through for this node (null if none). */
export const usePresentedResponse = (nodeId: string) =>
  usePresentation((s) => {
    if (!s.active) return null
    const r = s.steps[s.index]?.response
    return r?.nodeId === nodeId ? r.resId : null
  })
