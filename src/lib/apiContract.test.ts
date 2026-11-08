import { describe, expect, it } from 'vitest'
import { API, apiLayout, highlightLine, isValidJson, parseKV, prettyJson, statusColor, toCurl, toMarkdown, urlParts, DEFAULT_API } from './apiContract'
import type { ApiData } from '../types'

const api = (patch: Partial<ApiData> = {}): ApiData => ({ ...structuredClone(DEFAULT_API), color: '#3b82f6', ...patch })

describe('apiContract', () => {
  it('parses key/value lines with notes', () => {
    expect(parseKV('Authorization: Bearer x  # wajib\npage=1\n\nflag')).toEqual([
      { key: 'Authorization', value: 'Bearer x', note: 'wajib' },
      { key: 'page', value: '1', note: undefined },
      { key: 'flag', value: '', note: undefined },
    ])
  })

  it('highlights JSON tokens without losing text', () => {
    const line = '  "id": 12, "ok": true, "name": "a:b" }'
    const toks = highlightLine(line)
    expect(toks.map((t) => t.text).join('')).toBe(line)
    expect(toks.find((t) => t.text === '"id"')?.color).not.toBe(toks.find((t) => t.text === '"a:b"')?.color)
    expect(toks.find((t) => t.text === '12')).toBeTruthy()
  })

  it('layout height grows with content and skips empty sections', () => {
    const empty = apiLayout(api({ headers: '', query: '', body: '', responses: [] }))
    expect(empty.blocks).toEqual([])
    expect(empty.height).toBe(API.TITLE + API.URL + API.BOTTOM)
    const full = apiLayout(api())
    expect(full.blocks.filter((b) => b.kind === 'section').map((b) => b.kind === 'section' && b.label)).toEqual(['Headers', 'Request body', 'Responses'])
    expect(full.blocks.filter((b) => b.kind === 'response')).toHaveLength(2)
    expect(full.height).toBeGreaterThan(empty.height)
  })

  it('url params, statuses, json helpers', () => {
    expect(urlParts('/users/{id}/posts/:postId').filter((p) => p.param).map((p) => p.text)).toEqual(['{id}', ':postId'])
    expect(statusColor(201)).toBe(statusColor(200))
    expect(statusColor(404)).not.toBe(statusColor(500))
    expect(prettyJson('{"a":1}')).toBe('{\n  "a": 1\n}')
    expect(prettyJson('not json')).toBe('not json')
    expect(isValidJson('{')).toBe(false)
    expect(isValidJson('')).toBe(true)
  })

  it('exports cURL and Markdown', () => {
    const curl = toCurl(api({ query: 'page: 2' }))
    expect(curl).toContain("curl -X POST 'https://api.example.com/api/v1/users?page=2'")
    expect(curl).toContain("-H 'Content-Type: application/json'")
    expect(curl).toContain('"email": "budi@mail.com"')
    expect(toCurl(api({ method: 'GET' }))).not.toContain('-d ')
    const md = toMarkdown(api())
    expect(md).toContain('`POST /api/v1/users`')
    expect(md).toContain('**Response 400** — Bad Request')
  })
})
