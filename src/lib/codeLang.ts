import type { Extension } from '@uiw/react-codemirror'
import type { Lang } from '../types'

/** CodeMirror language packages are loaded only when needed (a separate chunk per language). Used by the editor & export. */
const LOADERS: Record<Lang, () => Promise<Extension>> = {
  javascript: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true })),
  typescript: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true })),
  python: () => import('@codemirror/lang-python').then((m) => m.python()),
  java: () => import('@codemirror/lang-java').then((m) => m.java()),
  cpp: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  sql: () => import('@codemirror/lang-sql').then((m) => m.sql()),
  html: () => import('@codemirror/lang-html').then((m) => m.html()),
  css: () => import('@codemirror/lang-css').then((m) => m.css()),
  json: () => import('@codemirror/lang-json').then((m) => m.json()),
}
const cache = new Map<Lang, Promise<Extension>>()
export function loadLang(l: Lang): Promise<Extension> {
  let p = cache.get(l)
  if (!p) { p = (LOADERS[l] ?? LOADERS.javascript)(); cache.set(l, p) }
  return p
}
