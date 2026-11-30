import { uid } from './id'
import { assetUrl, putAsset } from './api'

/**
 * Gambar disimpan sebagai file di `.specsight/assets/<id>`, dengan id = nama file berekstensi
 * (mis. `img_k3j2a1.webp`). Node gambar menyimpan id itu di `data.imageId`.
 */
export type ImageMeta = { id: string; name: string; width: number; height: number; type: string; size: number }

export const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_SIDE = 2400
const REENCODE_ABOVE = 1.5 * 1024 * 1024
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif' }

export const extFor = (type: string) => EXT[type] ?? 'png'
const newImageId = (type: string) => `${uid('img')}.${extFor(type)}`

async function toBlob(canvas: OffscreenCanvas, type: string, quality?: number) {
  return canvas.convertToBlob({ type, quality })
}

async function dimensions(b: Blob) {
  if (b.type === 'image/svg+xml') return svgSize(b)
  const bmp = await createImageBitmap(b)
  const d = { width: bmp.width, height: bmp.height }
  bmp.close()
  return d
}

/** Simpan gambar ke assets: perkecil jika sangat besar, encode ulang ke WebP jika file berat. */
export async function saveImage(input: Blob, name = 'image'): Promise<ImageMeta> {
  if (!input.type.startsWith('image/')) throw new Error(`"${name}" bukan file gambar`)
  if (input.size > MAX_FILE_BYTES) throw new Error(`"${name}" lebih dari 20 MB`)

  let blob = input
  let { width, height } = input.type === 'image/svg+xml' ? await svgSize(input) : { width: 0, height: 0 }
  if (input.type !== 'image/svg+xml') {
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

  const meta: ImageMeta = { id: newImageId(blob.type), name, width, height, type: blob.type, size: blob.size }
  await putAsset(meta.id, blob)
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

/** Simpan gambar hasil import JSON. Id lama tanpa ekstensi diberi id baru; mengembalikan id yang dipakai. */
export async function putImageWithId(id: string, blob: Blob): Promise<string> {
  const finalId = /\.[a-z0-9]+$/i.test(id) ? id : newImageId(blob.type)
  await putAsset(finalId, blob)
  return finalId
}

export async function getImageMeta(id: string): Promise<Pick<ImageMeta, 'width' | 'height' | 'type'> | null> {
  const res = await fetch(assetUrl(id))
  if (!res.ok) return null
  const b = await res.blob()
  return { ...(await dimensions(b)), type: b.type }
}

/** URL gambar untuk <img>; null = tanpa gambar. */
export const useImageUrl = (id: string | undefined): string | null => (id ? assetUrl(id) : null)

// ---------- base64 (export JSON) ----------
const blobToBase64 = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(',')[1] ?? '')
    r.onerror = () => rej(r.error)
    r.readAsDataURL(b)
  })

/** File asli sebagai base64 (untuk export JSON & embed). */
export async function getImageBase64(id: string): Promise<{ media_type: string; data: string } | null> {
  const res = await fetch(assetUrl(id)).catch(() => null)
  if (!res?.ok) return null
  const blob = await res.blob()
  return { media_type: blob.type, data: await blobToBase64(blob) }
}
