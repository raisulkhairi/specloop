import { useEffect, useState } from 'react'
import { createStore, del, get, keys, set } from 'idb-keyval'
import { uid } from './id'

/** Gambar disimpan sebagai Blob di IndexedDB (localStorage terlalu kecil). */
// nama IndexedDB lama (sebelum rename ke Syntext) dipertahankan supaya gambar tersimpan tidak hilang
const blobs = createStore('canva-flow-images', 'blobs')
const metas = createStore('canva-flow-image-meta', 'meta')

export type ImageMeta = { id: string; name: string; width: number; height: number; type: string; size: number; createdAt: number }

export const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_SIDE = 2400
const REENCODE_ABOVE = 1.5 * 1024 * 1024

async function toBlob(canvas: OffscreenCanvas, type: string, quality?: number) {
  return canvas.convertToBlob({ type, quality })
}

/** Simpan gambar: perkecil jika sangat besar, encode ulang ke WebP jika file berat. */
export async function saveImage(input: Blob, name = 'image'): Promise<ImageMeta> {
  if (!input.type.startsWith('image/')) throw new Error(`"${name}" bukan file gambar`)
  if (input.size > MAX_FILE_BYTES) throw new Error(`"${name}" lebih dari 20 MB`)

  let blob = input
  let width = 0
  let height = 0
  if (input.type === 'image/svg+xml') {
    const dims = await svgSize(input)
    width = dims.width
    height = dims.height
  } else {
    const bmp = await createImageBitmap(input)
    width = bmp.width
    height = bmp.height
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
    if (scale < 1 || input.size > REENCODE_ABOVE) {
      const w = Math.round(width * scale), h = Math.round(height * scale)
      const c = new OffscreenCanvas(w, h)
      c.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
      const out = await toBlob(c, 'image/webp', 0.9)
      if (out.size < input.size || scale < 1) { blob = out; width = w; height = h }
    }
    bmp.close()
  }

  const meta: ImageMeta = { id: uid('img'), name, width, height, type: blob.type, size: blob.size, createdAt: Date.now() }
  await set(meta.id, blob, blobs)
  await set(meta.id, meta, metas)
  return meta
}

async function svgSize(b: Blob) {
  const url = URL.createObjectURL(b)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { width: img.naturalWidth || 300, height: img.naturalHeight || 300 }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const getImageBlob = (id: string) => get<Blob>(id, blobs)
export const getImageMeta = (id: string) => get<ImageMeta>(id, metas)

export async function listImages(): Promise<ImageMeta[]> {
  const ids = (await keys(metas)) as string[]
  const all = await Promise.all(ids.map((id) => get<ImageMeta>(id, metas)))
  return all.filter((m): m is ImageMeta => !!m).sort((a, b) => b.createdAt - a.createdAt)
}

export async function deleteImage(id: string) {
  const u = urlCache.get(id)
  if (u) URL.revokeObjectURL(u)
  urlCache.delete(id)
  await del(id, blobs)
  await del(id, metas)
}

/** Hapus gambar yang tidak dipakai dokumen mana pun. */
export async function gcImages(referenced: Set<string>) {
  const ids = (await keys(blobs)) as string[]
  await Promise.all(ids.filter((id) => !referenced.has(id)).map(deleteImage))
}

/** Simpan blob dengan id tertentu (dipakai saat import JSON). */
export async function putImageWithId(id: string, blob: Blob, name: string) {
  const exists = await get(id, blobs)
  if (exists) return
  const bmp = blob.type === 'image/svg+xml' ? await svgSize(blob) : await createImageBitmap(blob)
  const meta: ImageMeta = { id, name, width: bmp.width, height: bmp.height, type: blob.type, size: blob.size, createdAt: Date.now() }
  if ('close' in bmp) bmp.close()
  await set(id, blob, blobs)
  await set(id, meta, metas)
}

// ---------- object URL cache ----------
const urlCache = new Map<string, string>()
const pending = new Map<string, Promise<string | null>>()

export function imageUrl(id: string): Promise<string | null> {
  const hit = urlCache.get(id)
  if (hit) return Promise.resolve(hit)
  let p = pending.get(id)
  if (!p) {
    p = getImageBlob(id).then((b) => {
      pending.delete(id)
      if (!b) return null
      const u = URL.createObjectURL(b)
      urlCache.set(id, u)
      return u
    })
    pending.set(id, p)
  }
  return p
}

/** URL gambar untuk <img>. undefined = sedang memuat, null = tidak ditemukan. */
export function useImageUrl(id: string | undefined) {
  const [url, setUrl] = useState<string | null | undefined>(id ? urlCache.get(id) : null)
  useEffect(() => {
    if (!id) { setUrl(null); return }
    let alive = true
    const cached = urlCache.get(id)
    if (cached) { setUrl(cached); return }
    setUrl(undefined)
    imageUrl(id).then((u) => alive && setUrl(u))
    return () => { alive = false }
  }, [id])
  return url
}

// ---------- base64 (AI & export JSON) ----------
export type MediaType = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'

const blobToBase64 = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(',')[1] ?? '')
    r.onerror = () => rej(r.error)
    r.readAsDataURL(b)
  })

/**
 * Base64 untuk AI: sisi terpanjang ≤ maxSide, format yang didukung API
 * (SVG dirasterisasi). Tanpa maxSide → file asli (untuk export JSON).
 */
export async function getImageBase64(id: string, maxSide?: number): Promise<{ media_type: string; data: string } | null> {
  const blob = await getImageBlob(id)
  if (!blob) return null
  if (!maxSide) return { media_type: blob.type, data: await blobToBase64(blob) }

  const supported = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(blob.type)
  let source: ImageBitmap
  if (blob.type === 'image/svg+xml') {
    const url = await imageUrl(id)
    const img = new Image()
    img.src = url!
    await img.decode()
    source = await createImageBitmap(img)
  } else source = await createImageBitmap(blob)

  const scale = Math.min(1, maxSide / Math.max(source.width, source.height))
  if (supported && scale === 1 && blob.size < 3.5 * 1024 * 1024) {
    source.close()
    return { media_type: blob.type, data: await blobToBase64(blob) }
  }
  const w = Math.round(source.width * scale), h = Math.round(source.height * scale)
  const c = new OffscreenCanvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff' // JPEG tidak punya transparansi
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(source, 0, 0, w, h)
  source.close()
  const out = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
  return { media_type: 'image/jpeg', data: await blobToBase64(out) }
}
