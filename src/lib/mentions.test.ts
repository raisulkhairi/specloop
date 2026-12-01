import { describe, expect, it } from 'vitest'
import { decodeMentions, encodeMentions, mentionLabel, parseMentions } from './mentions'
import { makeNode } from './nodeFactory'

const shape = (id: string, label: string) => makeNode({ kind: 'shape', shape: 'process', label }, { x: 0, y: 0 }, id)

describe('encodeMentions', () => {
  it('a recorded @Label → exact token; other text is unchanged', () => {
    const t = encodeMentions('make @Login validation red', [{ id: 'login', label: 'Login validation' }])
    expect(t).toBe('make @[Login validation](login) red')
  })
  it('same label twice → ids used in order; longest label first', () => {
    const ms = [{ id: 'a', label: 'Login' }, { id: 'b', label: 'Login' }, { id: 'c', label: 'Login API' }]
    expect(encodeMentions('@Login API then @Login and @Login', ms)).toBe('@[Login API](c) then @[Login](a) and @[Login](b)')
  })
  it('a mention edited by the user becomes plain text', () => {
    expect(encodeMentions('check @Login', [{ id: 'login', label: 'Login validation' }])).toBe('check @Login')
  })
})

describe('parseMentions', () => {
  it('splits text and tokens', () => {
    expect(parseMentions('delete @[Error](err) and @[Done](done).')).toEqual([
      { text: 'delete ' }, { mention: { label: 'Error', id: 'err' } }, { text: ' and ' }, { mention: { label: 'Done', id: 'done' } }, { text: '.' },
    ])
    expect(parseMentions('no mention')).toEqual([{ text: 'no mention' }])
  })
})

describe('mentionLabel', () => {
  it('label is safe for tokens', () => {
    expect(mentionLabel(shape('x', 'Check [stock]\nwarehouse'))).toBe('Check stock warehouse')
    expect(mentionLabel(shape('y', 'x'.repeat(60))).length).toBe(40)
  })
})

describe('decodeMentions (for editing)', () => {
  it('token → @Label + references; encoding again yields the original text', () => {
    const src = 'connect @[Login validation](login) to @[Dashboard](dash)'
    const d = decodeMentions(src)
    expect(d).toEqual({ text: 'connect @Login validation to @Dashboard', refs: [{ id: 'login', label: 'Login validation' }, { id: 'dash', label: 'Dashboard' }] })
    expect(encodeMentions(d.text, d.refs)).toBe(src)
  })
})
