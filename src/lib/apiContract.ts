/**
 * "API Contract" element: one HTTP endpoint — method, URL, headers, query, request body, and responses per status.
 * Pure data + layout (height of each section) shared by the canvas node and the SVG export.
 */
import type { ApiData, ApiResponse, HttpMethod } from '../types'

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
export const METHOD_COLOR: Record<HttpMethod, string> = {
  GET: '#10b981', POST: '#3b82f6', PUT: '#f59e0b', PATCH: '#a78bfa', DELETE: '#ef4444', HEAD: '#64748b', OPTIONS: '#64748b',
}
export const DEFAULT_API_COLOR = '#3b82f6'

export const statusColor = (s: number) => (s >= 500 ? '#ef4444' : s >= 400 ? '#f59e0b' : s >= 300 ? '#3b82f6' : s >= 200 ? '#10b981' : '#64748b')

const STATUS_TEXT: Record<number, string> = {
  200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict',
  410: 'Gone', 413: 'Payload Too Large', 415: 'Unsupported Media Type', 422: 'Unprocessable Entity', 429: 'Too Many Requests',
  500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
}
export const statusText = (s: number) => STATUS_TEXT[s] ?? ''

/** Statuses offered as quick buttons in the editor. */
export const QUICK_STATUSES = [200, 201, 204, 400, 401, 403, 404, 422, 500] as const

let seq = 0
export const rid = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`

export function defaultResponseBody(status: number): string {
  if (status === 204) return ''
  if (status >= 400) return JSON.stringify({ error: { code: (statusText(status) || 'ERROR').toUpperCase().replace(/\s+/g, '_'), message: statusText(status) || 'Error' } }, null, 2)
  return JSON.stringify({ data: {} }, null, 2)
}
export const makeResponse = (status: number, body = defaultResponseBody(status), description = statusText(status)): ApiResponse => ({ id: rid(), status, description, body })

export const DEFAULT_API: Omit<ApiData, 'color'> = {
  title: 'Create new user',
  method: 'POST',
  url: '/api/v1/users',
  description: '',
  headers: 'Authorization: Bearer <token>\nContent-Type: application/json',
  query: '',
  body: JSON.stringify({ name: 'Jane', email: 'jane@mail.com', role: 'member' }, null, 2),
  responses: [
    { id: 'ok', status: 201, description: 'Created', body: JSON.stringify({ data: { id: 'usr_123', name: 'Jane', email: 'jane@mail.com', createdAt: '2026-01-01T00:00:00Z' } }, null, 2) },
    { id: 'bad', status: 400, description: 'Bad Request', body: JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'email is required' } }, null, 2) },
  ],
}

// ---------------------------------------------------------------- "Key: value  # note" lines

export type KV = { key: string; value: string; note?: string }
export function parseKV(text: string): KV[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    let note: string | undefined
    const c = l.match(/\s+#\s?(.*)$/)
    if (c) { note = c[1].trim() || undefined; l = l.slice(0, c.index) }
    const i = l.search(/[:=]/)
    return i === -1 ? { key: l.trim(), value: '', note } : { key: l.slice(0, i).trim(), value: l.slice(i + 1).trim(), note }
  })
}

// ---------------------------------------------------------------- JSON highlight (synchronous, also for free text)

export type Tok = { text: string; color: string }
export const CODE_COLORS = { fg: '#a9b1d6', key: '#7aa2f7', string: '#9ece6a', number: '#ff9e64', literal: '#bb9af7', punct: '#787c99', comment: '#565f89' }
const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b|\b(true|false|null)\b|(\/\/.*$)|([{}[\],:])/g

export function highlightLine(line: string): Tok[] {
  const out: Tok[] = []
  let last = 0
  for (const m of line.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), color: CODE_COLORS.fg })
    if (m[1]) {
      out.push({ text: m[1], color: m[2] ? CODE_COLORS.key : CODE_COLORS.string })
      if (m[2]) out.push({ text: m[2], color: CODE_COLORS.punct })
    } else if (m[3]) out.push({ text: m[3], color: CODE_COLORS.number })
    else if (m[4]) out.push({ text: m[4], color: CODE_COLORS.literal })
    else if (m[5]) out.push({ text: m[5], color: CODE_COLORS.comment })
    else out.push({ text: m[6], color: CODE_COLORS.punct })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last), color: CODE_COLORS.fg })
  return out
}

/** Pretty-print JSON (2 spaces); non-JSON text is returned as is. */
export function prettyJson(text: string): string {
  if (!text.trim()) return text
  try { return JSON.stringify(JSON.parse(text), null, 2) } catch { return text }
}
export const isValidJson = (text: string) => { if (!text.trim()) return true; try { JSON.parse(text); return true } catch { return false } }

// ---------------------------------------------------------------- layout

export const API = {
  TITLE: 34, URL: 40, SECTION: 26, ROW: 19, RESP: 28, PAD_X: 12, GAP: 6, BOTTOM: 10, WIDTH: 440, MIN_WIDTH: 300,
} as const

const lines = (s: string) => (s.trim() ? s.replace(/\s+$/, '').split('\n') : [])

export type Block =
  | { kind: 'section'; label: string; y: number; extra?: string }
  | { kind: 'kv'; y: number; rows: KV[] }
  | { kind: 'code'; y: number; lines: string[] }
  | { kind: 'text'; y: number; lines: string[] }
  | { kind: 'response'; y: number; res: ApiResponse }

/** Block arrangement from top to bottom (y relative to the node) + total height. */
export function apiLayout(d: Pick<ApiData, 'description' | 'headers' | 'query' | 'body' | 'responses'>) {
  const blocks: Block[] = []
  let y = API.TITLE + API.URL
  const desc = lines(d.description)
  if (desc.length) { blocks.push({ kind: 'text', y: y + API.GAP, lines: desc }); y += API.GAP + desc.length * API.ROW }
  const section = (label: string, extra?: string) => { blocks.push({ kind: 'section', label, y, extra }); y += API.SECTION }
  const headers = parseKV(d.headers), query = parseKV(d.query), body = lines(d.body)
  if (headers.length) { section('Headers', `${headers.length}`); blocks.push({ kind: 'kv', y, rows: headers }); y += headers.length * API.ROW + API.GAP }
  if (query.length) { section('Query params', `${query.length}`); blocks.push({ kind: 'kv', y, rows: query }); y += query.length * API.ROW + API.GAP }
  if (body.length) { section('Request body', 'JSON'); blocks.push({ kind: 'code', y, lines: body }); y += body.length * API.ROW + API.GAP }
  if (d.responses.length) {
    section('Responses', `${d.responses.length}`)
    for (const res of d.responses) {
      blocks.push({ kind: 'response', y, res }); y += API.RESP
      const b = lines(res.body)
      if (b.length) { blocks.push({ kind: 'code', y, lines: b }); y += b.length * API.ROW }
      y += API.GAP
    }
  }
  return { blocks, height: y + API.BOTTOM }
}

/** y (relative to the node) of the middle of response `resId`'s status row; undefined if absent. */
export function responseRow(d: Pick<ApiData, 'description' | 'headers' | 'query' | 'body' | 'responses'>, resId: string | undefined): number | undefined {
  if (!resId) return undefined
  const b = apiLayout(d).blocks.find((x) => x.kind === 'response' && x.res.id === resId)
  return b ? b.y + API.RESP / 2 : undefined
}

/** connection handle id per response: `res:<id>:l` / `res:<id>:r`. */
export const responseHandleId = (resId: string, side: 'l' | 'r') => `res:${resId}:${side}`
export const responseFromHandle = (h?: string | null) => h?.match(/^res:(.+):[lr]$/)?.[1]

export function apiSize(d: ApiData, w: number = API.WIDTH) {
  return { width: Math.max(API.MIN_WIDTH, w), height: apiLayout(d).height }
}

/** URL segments: path parameters (`{id}` or `:id`) are highlighted. */
export function urlParts(url: string): { text: string; param: boolean }[] {
  const out: { text: string; param: boolean }[] = []
  let last = 0
  for (const m of url.matchAll(/\{[^}/]+\}|(?<=\/):[A-Za-z_]\w*/g)) {
    if (m.index > last) out.push({ text: url.slice(last, m.index), param: false })
    out.push({ text: m[0], param: true })
    last = m.index + m[0].length
  }
  if (last < url.length) out.push({ text: url.slice(last), param: false })
  return out
}

// ---------------------------------------------------------------- copy as

const BASE = 'https://api.example.com'
export function toCurl(d: ApiData): string {
  const q = parseKV(d.query).map((k) => `${encodeURIComponent(k.key)}=${encodeURIComponent(k.value)}`).join('&')
  const url = (/^https?:\/\//.test(d.url) ? d.url : BASE + (d.url.startsWith('/') ? '' : '/') + d.url) + (q ? `${d.url.includes('?') ? '&' : '?'}${q}` : '')
  const parts = [`curl -X ${d.method} '${url}'`]
  for (const h of parseKV(d.headers)) parts.push(`  -H '${h.key}: ${h.value}'`)
  if (d.body.trim() && d.method !== 'GET' && d.method !== 'HEAD') parts.push(`  -d '${prettyJson(d.body).replace(/'/g, `'\\''`)}'`)
  return parts.join(' \\\n')
}

export function toMarkdown(d: ApiData): string {
  const out = [`### ${d.title || `${d.method} ${d.url}`}`, '', `\`${d.method} ${d.url}\``, '']
  if (d.description.trim()) out.push(d.description.trim(), '')
  const table = (title: string, rows: KV[]) => {
    if (!rows.length) return
    out.push(`**${title}**`, '', '| Name | Value | Description |', '| --- | --- | --- |', ...rows.map((r) => `| \`${r.key}\` | ${r.value ? `\`${r.value}\`` : ''} | ${r.note ?? ''} |`), '')
  }
  table('Headers', parseKV(d.headers))
  table('Query params', parseKV(d.query))
  if (d.body.trim()) out.push('**Request body**', '', '```json', d.body.trim(), '```', '')
  for (const r of d.responses) {
    out.push(`**Response ${r.status}**${r.description ? ` — ${r.description}` : ''}`, '')
    if (r.body.trim()) out.push('```json', r.body.trim(), '```', '')
  }
  return out.join('\n').trim() + '\n'
}
