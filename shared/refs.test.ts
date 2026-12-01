import { describe, expect, it } from 'vitest'
import { filePathToHash, hashToFilePath, rewriteRefs } from './refs.ts'

describe('filePathToHash / hashToFilePath', () => {
  it('each segment is encoded, / is kept', () => {
    expect(filePathToHash('flows/my login.canvas.json')).toBe('#/f/flows/my%20login.canvas.json')
  })
  it('paths with spaces & unicode round-trip through the hash (with/without ?node=)', () => {
    const p = 'docs/plan ü.md'
    expect(hashToFilePath(filePathToHash(p) + '?node=x')).toBe(p)
    expect(hashToFilePath(filePathToHash(p))).toBe(p)
  })
  it('other hash → null', () => {
    expect(hashToFilePath('#/p/prj/doc')).toBeNull()
    expect(hashToFilePath('')).toBeNull()
  })
})

describe('rewriteRefs', () => {
  it('rewrite file: embed & link; similar prefixes untouched', () => {
    const md = '```embed\ndoc: flows/login.canvas.json\nnode: a\n```\n[x](#/f/flows/login.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)'
    expect(rewriteRefs(md, 'flows/login.canvas.json', 'auth/signin.canvas.json'))
      .toBe('```embed\ndoc: auth/signin.canvas.json\nnode: a\n```\n[x](#/f/auth/signin.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)')
  })
  it('rewrite folder: every file under it, not folders with the same prefix', () => {
    expect(rewriteRefs('doc: flows/a.canvas.json\n#/f/flows/b%20c.md #/f/flowsX/a.md', 'flows', 'diagrams'))
      .toBe('doc: diagrams/a.canvas.json\n#/f/diagrams/b%20c.md #/f/flowsX/a.md')
  })
  it('a new path with spaces is written encoded in links, raw in doc:', () => {
    expect(rewriteRefs('doc: a.md\n[a](#/f/a.md)', 'a.md', 'b c.md')).toBe('doc: b c.md\n[a](#/f/b%20c.md)')
  })
  it('inside a JSON string (canvas comment) it is replaced too', () => {
    const json = JSON.stringify({ text: 'see #/f/flows/login.canvas.json?node=x' })
    expect(JSON.parse(rewriteRefs(json, 'flows', 'diagrams')).text).toBe('see #/f/diagrams/login.canvas.json?node=x')
  })
  it('no references → text exactly the same', () => {
    expect(rewriteRefs('nothing here', 'a.md', 'b.md')).toBe('nothing here')
  })
})

describe('rewriteRefs paths with spaces (review finding C1)', () => {
  it('renaming a file with spaces updates the doc: line', () => {
    expect(rewriteRefs('```embed\ndoc: New editor.canvas.json\n```', 'New editor.canvas.json', 'Login.canvas.json')).toBe('```embed\ndoc: Login.canvas.json\n```')
  })
})
