/**
 * Aturan sinkronisasi file yang terbuka dengan disk. Versi di disk selalu menang: edit lokal yang
 * belum tersimpan dibuang, tetapi lebih dulu disalin ke clipboard supaya tidak hilang tanpa jejak.
 */
export type ExternalDecision = 'ignore' | 'reload' | 'reload-discard'

/** `diskVersion` null = file sudah tidak ada di disk. */
export function decideOnExternalChange(s: { dirty: boolean; baseVersion: string | null }, diskVersion: string | null): ExternalDecision {
  if (diskVersion !== null && diskVersion === s.baseVersion) return 'ignore'
  return s.dirty ? 'reload-discard' : 'reload'
}

export function conflictMessage(_kind: 'canvas' | 'doc'): string {
  return 'File diubah dari luar. Edit terakhir Anda tidak tersimpan dan sudah disalin ke clipboard.'
}

/** Salin teks ke clipboard; gagal (mis. tab tidak fokus) tidak menghentikan pemuatan ulang. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
