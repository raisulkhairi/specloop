import { describe, expect, it, vi } from 'vitest'

class FakeEventSource {
  static last: FakeEventSource
  onmessage: ((m: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onopen: (() => void) | null = null
  constructor() { FakeEventSource.last = this }
  close() {}
}
vi.stubGlobal('EventSource', FakeEventSource)

const { subscribe, CLIENT_ID } = await import('./api')

describe('subscribe', () => {
  it("skips events about this tab's own writes, passes other tabs' and external ones", () => {
    const got: unknown[] = []
    subscribe((e) => got.push(e))
    const send = (e: object) => FakeEventSource.last.onmessage!({ data: JSON.stringify(e) })
    send({ type: 'changed', path: 'a.md', version: 'v1', by: CLIENT_ID })
    send({ type: 'changed', path: 'a.md', version: 'v2', by: 'other-tab' })
    send({ type: 'removed', path: 'b.md' })
    FakeEventSource.last.onmessage!({ data: 'not json' })
    expect(got).toEqual([
      { type: 'changed', path: 'a.md', version: 'v2', by: 'other-tab' },
      { type: 'removed', path: 'b.md' },
    ])
  })
})
