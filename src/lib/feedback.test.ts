import { describe, expect, it } from 'vitest'
import { lineDiff, openComments } from './feedback'
import { makeNode } from './nodeFactory'

const shape = (id: string, label: string) => makeNode({ kind: 'shape', shape: 'process', label }, { x: 0, y: 0 }, id)
const comment = (id: string, target: string | undefined, text: string, resolved = false) => {
  const c = makeNode({ kind: 'comment', target, text }, { x: 0, y: 0 }, id)
  return c.type === 'comment' ? { ...c, data: { ...c.data, resolved } } : c
}

describe('openComments', () => {
  it('only unresolved comments, with the label of the commented element', () => {
    const nodes = [shape('valid', 'Validate email'), comment('c1', 'valid', 'Add domain check'), comment('c2', undefined, 'General'), comment('c3', 'valid', 'Done', true)]
    expect(openComments(nodes)).toEqual([
      { id: 'c1', target: 'valid', targetLabel: 'Validate email', thread: [expect.objectContaining({ text: 'Add domain check' })] },
      { id: 'c2', thread: [expect.objectContaining({ text: 'General' })] },
    ])
  })
  it('target that no longer exists → no label', () => {
    expect(openComments([comment('c1', 'gone', 'x')])[0]).toEqual(expect.objectContaining({ target: 'gone', targetLabel: undefined }))
  })
})

describe('lineDiff', () => {
  it('same content → empty string', () => { expect(lineDiff('a\nb\n', 'a\nb\n')).toBe('') })
  it('changed lines marked -/+ with context and line numbers', () => {
    const a = ['1', '2', '3', '4', '5', '6', '7', '8'].join('\n')
    const b = ['1', '2', '3', 'FOUR', '5', '6', '7', '8'].join('\n')
    expect(lineDiff(a, b)).toBe(['@@ line 2 @@', '  2', '  3', '- 4', '+ FOUR', '  5', '  6'].join('\n'))
  })
  it('new file → all lines +', () => { expect(lineDiff('', 'x\ny')).toBe(['@@ line 1 @@', '+ x', '+ y'].join('\n')) })
})
