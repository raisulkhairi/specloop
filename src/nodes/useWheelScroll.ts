import { useEffect, type RefObject } from 'react'

/** Apakah elemen (atau leluhurnya sampai `root`) masih bisa digulir ke arah delta. */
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
 * Area bergulir di dalam node (pengganti class `nowheel`, yang memblokir zoom kanvas sepenuhnya):
 * - Ctrl/⌘ + scroll dan pinch trackpad → tetap zoom kanvas
 * - scroll biasa → menggulir isi area bila masih bisa digulir; bila sudah mentok, kanvas yang bergeser
 */
export function useWheelScroll(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      // listener native di elemen ini berjalan sebelum d3-zoom React Flow di leluhurnya
      if (canScroll(e.target as HTMLElement, root, e.deltaX, e.deltaY)) e.stopPropagation()
    }
    root.addEventListener('wheel', onWheel, { passive: true })
    return () => root.removeEventListener('wheel', onWheel)
  }, [ref])
}
