import { describe, expect, it } from 'vitest'
import { asciiTree, fileKind, looksLikeTree, parseTree, treeSize, TREE } from './fileTree'

const simple = (src: string) => parseTree(src).map((r) => `${r.depth}:${r.name}${r.folder ? '/' : ''}`)

describe('parseTree', () => {
  it('reads indentation of any width; parents become folders', () => {
    expect(simple('app\n  src\n    main.ts\n  README.md')).toEqual(['0:app/', '1:src/', '2:main.ts', '1:README.md'])
    expect(simple('app\n\tsrc\n\t\tmain.ts')).toEqual(['0:app/', '1:src/', '2:main.ts'])
    expect(simple('a\n    b\n        c\n    d')).toEqual(['0:a/', '1:b/', '2:c', '1:d'])
  })

  it('trailing slash marks an empty folder; comments are split off', () => {
    const rows = parseTree('dist/\nindex.ts  # entry // x')
    expect(rows[0]).toMatchObject({ name: 'dist', folder: true })
    expect(rows[1]).toMatchObject({ name: 'index.ts', folder: false, comment: 'entry // x' })
  })

  it('accepts `tree` output and ASCII / markdown variants', () => {
    const tree = '.\n├── src\n│   ├── a.ts\n│   └── b.ts\n└── package.json'
    expect(simple(tree)).toEqual(['0:./', '1:src/', '2:a.ts', '2:b.ts', '1:package.json'])
    expect(simple('root\n|-- lib\n|   `-- x.js\n`-- y.js')).toEqual(['0:root/', '1:lib/', '2:x.js', '1:y.js'])
    expect(simple('- docs\n  - intro.md')).toEqual(['0:docs/', '1:intro.md'])
  })

  it('computes last-child and guide lines', () => {
    const rows = parseTree('r\n  a\n    a1\n  b\n    b1')
    expect(rows.map((r) => r.last)).toEqual([true, false, true, true, true])
    expect(rows[2].guides).toEqual([true]) // a1: line from a (b still follows)
    expect(rows[4].guides).toEqual([false]) // b1: b is the last child
  })

  it('round-trips to tree text', () => {
    const src = 'r/\n  a/\n    a1.ts\n  b.md  # note'
    expect(asciiTree(parseTree(src))).toBe('r/\n├── a/\n│   └── a1.ts\n└── b.md  # note')
    expect(simple(asciiTree(parseTree(src)))).toEqual(simple(src))
  })
})

describe('helpers', () => {
  it('sizes, detection, file kinds', () => {
    expect(treeSize('a\n  b').height).toBe(TREE.HEAD + TREE.PAD_Y * 2 + 2 * TREE.ROW)
    expect(treeSize('a', 50).width).toBe(TREE.MIN_WIDTH)
    expect(looksLikeTree('.\n├── a\n└── b')).toBe(true)
    expect(looksLikeTree('hello\nworld')).toBe(false)
    expect(fileKind({ name: 'App.tsx', folder: false })).toBe('code')
    expect(fileKind({ name: '.env', folder: false })).toBe('config')
    expect(fileKind({ name: 'src', folder: true })).toBe('folder')
  })
})
