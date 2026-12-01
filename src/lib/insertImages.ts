import { useDocStore } from '../store/useDocStore'
import { makeNode } from './nodeFactory'
import { saveImage, type ImageMeta } from './imageStore'
import { toast } from '../components/Toast'
import type { AppNode } from '../types'

export const imageFiles = (list: FileList | File[] | null | undefined) => Array.from(list ?? []).filter((f) => f.type.startsWith('image/'))

/** Create nodes from saved images; centered at `center`, cascaded if there is more than one. */
export function placeImageNodes(metas: ImageMeta[], center: { x: number; y: number }, select = true): AppNode[] {
  const nodes = metas.map((m, i) => {
    const n = makeNode({ kind: 'image', imageId: m.id, name: m.name, width: m.width, height: m.height }, { x: 0, y: 0 })
    n.position = { x: center.x - (n.width ?? 0) / 2 + i * 32, y: center.y - (n.height ?? 0) / 2 + i * 32 }
    return n
  })
  if (nodes.length) {
    useDocStore.getState().addNodes(nodes)
    if (!select) useDocStore.getState().setGraph(useDocStore.getState().nodes.map((n) => ({ ...n, selected: false }) as AppNode), useDocStore.getState().edges)
  }
  return nodes
}

/** Save image files to assets/ then add them to the canvas (one undo step). */
export async function addImagesToCanvas(files: (File | Blob)[], center: { x: number; y: number }): Promise<AppNode[]> {
  const metas: ImageMeta[] = []
  for (const f of files) {
    try {
      metas.push(await saveImage(f, 'name' in f && f.name ? f.name : `pasted-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`))
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }
  const nodes = placeImageNodes(metas, center)
  if (nodes.length) toast(nodes.length > 1 ? `${nodes.length} images added to the canvas` : 'Image pasted onto the canvas', 'success')
  return nodes
}

/** Fetch an image from a URL (e.g. from "copy image address"). Fails if the server does not allow CORS. */
export async function fetchImageUrl(url: string): Promise<File> {
  const res = await fetch(url, { mode: 'cors' })
  if (!res.ok) throw new Error(`Failed to fetch image (${res.status})`)
  const blob = await res.blob()
  if (!blob.type.startsWith('image/')) throw new Error('That URL is not an image')
  const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'image')
  return new File([blob], name, { type: blob.type })
}

export const IMAGE_URL_RE = /^https?:\/\/\S+\.(png|jpe?g|gif|webp|svg|avif)(\?\S*)?$/i
