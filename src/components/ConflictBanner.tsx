import { useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { diskText, dismissConflict, keepMine, useConflict } from '../store/useConflict'
import { copyText } from '../lib/sync'
import { lineDiff } from '../lib/feedback'
import { confirmDialog } from '../lib/dialog'
import { toast } from './Toast'

/** Muncul di atas file yang terbuka bila file itu diubah dari luar saat developer punya edit yang belum tersimpan. */
export function ConflictBanner({ path }: { path: string }) {
  const c = useConflict((s) => (s.current?.path === path ? s.current : null))
  const [diff, setDiff] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!c) return null

  const toggleDiff = async () => {
    if (diff !== null) { setDiff(null); return }
    try {
      const disk = await diskText(path)
      setDiff(lineDiff(disk.content ?? '', c.mine) || '(tidak ada perbedaan)')
    } catch (err) { toast((err as Error).message, 'error') }
  }
  const applyMine = async () => {
    const ok = await confirmDialog({
      title: 'Pakai edit Anda?',
      message: 'Isi file sekarang akan ditimpa dengan edit Anda. Versi yang ditimpa tetap tersimpan di .specsight/.history/.',
      confirmLabel: 'Pakai edit saya',
    })
    if (!ok) return
    setBusy(true)
    try {
      if (await keepMine()) { setDiff(null); toast('Edit Anda dipakai lagi', 'success') }
      else toast('File berubah lagi saat disimpan. Coba sekali lagi.', 'error')
    } catch (err) { toast((err as Error).message, 'error') } finally { setBusy(false) }
  }
  const copy = async () => {
    if (await copyText(c.mine)) toast('Edit Anda disalin ke clipboard', 'success')
    else toast('Gagal menyalin ke clipboard', 'error')
  }

  const btn = 'shrink-0 rounded-lg border border-red-300/30 px-2.5 py-1 hover:bg-red-400/10 disabled:opacity-50'
  return (
    <div className="shrink-0 border-b border-bad/40 bg-[#2a1418] text-[13px] text-red-100" role="alert">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-2.5">
        <AlertTriangle size={15} className="shrink-0 text-red-300" />
        <p className="min-w-0 flex-1">File ini diubah dari luar (misalnya oleh Claude) saat Anda sedang mengedit. Yang tampil sekarang isi file terbaru; edit Anda belum hilang.</p>
        <button onClick={() => void toggleDiff()} className={btn}>{diff === null ? 'Lihat perbedaan' : 'Sembunyikan perbedaan'}</button>
        <button onClick={() => void applyMine()} disabled={busy} className={btn}>Pakai edit saya</button>
        <button onClick={() => void copy()} className={btn}>Salin edit saya</button>
        <button onClick={dismissConflict} title="Abaikan edit saya" aria-label="Abaikan edit saya" className="grid h-7 w-7 shrink-0 place-items-center rounded-md hover:bg-red-400/10"><X size={15} /></button>
      </div>
      {diff !== null && (
        <div className="border-t border-bad/30 px-4 pb-3 pt-2">
          <p className="mb-1.5 text-[12px] text-red-100/70"><span className="text-red-300">−</span> isi file sekarang · <span className="text-emerald-300">+</span> edit Anda</p>
          <pre className="scroll-thin max-h-64 overflow-auto rounded-lg bg-black/30 p-2.5 font-mono text-[12px] leading-relaxed">
            {diff.split('\n').map((l, i) => <div key={i} className={l.startsWith('+ ') ? 'text-emerald-300' : l.startsWith('- ') ? 'text-red-300' : l.startsWith('@@') ? 'text-dim' : 'text-red-100/60'}>{l}</div>)}
          </pre>
        </div>
      )}
    </div>
  )
}
