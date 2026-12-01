import type { ReactNode } from 'react'
import { create } from 'zustand'

/** Custom dialogs replacing the browser's built-in confirm/prompt/alert; rendered by <DialogHost />. */
type Base = { title: string; message?: ReactNode }
export type Req =
  | (Base & { type: 'confirm'; confirmLabel: string; cancelLabel: string; danger: boolean; resolve: (v: boolean) => void })
  | (Base & { type: 'prompt'; confirmLabel: string; cancelLabel: string; label: string; defaultValue: string; placeholder?: string; resolve: (v: string | null) => void })
  | (Base & { type: 'alert'; confirmLabel: string; tone: 'error' | 'info'; resolve: () => void })

export const useDialogs = create<{ queue: (Req & { id: number })[] }>(() => ({ queue: [] }))
let seq = 0
const push = (r: Req) => useDialogs.setState((s) => ({ queue: [...s.queue, { ...r, id: ++seq }] }))
export const pop = () => useDialogs.setState((s) => ({ queue: s.queue.slice(1) }))

/** Replacement for `window.confirm`: resolves `true` when confirmed. */
export function confirmDialog(o: { title: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => push({ type: 'confirm', confirmLabel: 'Yes', cancelLabel: 'Cancel', danger: false, ...o, resolve }))
}

/** Replacement for `window.prompt`: resolves the text (trimmed) or `null` when cancelled / empty. */
export function promptDialog(o: { title: string; message?: ReactNode; label?: string; defaultValue?: string; placeholder?: string; confirmLabel?: string; cancelLabel?: string }): Promise<string | null> {
  return new Promise((resolve) => push({ type: 'prompt', label: 'Name', defaultValue: '', confirmLabel: 'Save', cancelLabel: 'Cancel', ...o, resolve }))
}

/** Replacement for `window.alert`. */
export function alertDialog(o: { title: string; message?: ReactNode; tone?: 'error' | 'info'; confirmLabel?: string }): Promise<void> {
  return new Promise((resolve) => push({ type: 'alert', tone: 'info', confirmLabel: 'OK', ...o, resolve }))
}

