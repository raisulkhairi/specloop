import { useEffect, type RefObject } from 'react'

/** Whether the element (or its ancestors up to `root`) can still scroll in the delta direction. */
function canScroll(el: HTMLElement | null, root: HTMLElement, dx: number, dy: number): boolean {
  for (let n = el; n; n = n === root ? null : n.parentElement) {
    const s = getComputedStyle(n)
    if (dy && /(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) {
      if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true
    }
    if (dx && /(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1) {
      if (dx < 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1) return true
    }
  }
  return false
}

/**
 * Scrollable area inside a node (replaces the `nowheel` class, which blocks canvas zoom entirely):
 * - Ctrl/⌘ + scroll and trackpad pinch → still zoom the canvas
 * - plain scroll → scrolls the area's content while it can still scroll; once it hits the end, the canvas pans
 */
export function useWheelScroll(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      // the native listener on this element runs before React Flow's d3-zoom on its ancestor
      if (canScroll(e.target as HTMLElement, root, e.deltaX, e.deltaY)) e.stopPropagation()
    }
    root.addEventListener('wheel', onWheel, { passive: true })
    return () => root.removeEventListener('wheel', onWheel)
  }, [ref])
}
