import { describe, expect, it } from 'vitest'
import { embeddable, embedSnippet, findEmbeds, parseEmbed } from './embed'
import { makeNode } from './nodeFactory'

describe('embed', () => {
  it('round-trips the snippet', () => {
    const s = embedSnippet({ doc: 'd1', node: 'n_2' })
    expect(s).toBe('```embed\ndoc: d1\nnode: n_2\n```')
    expect(parseEmbed('doc: d1\nnode: n_2')).toEqual({ doc: 'd1', node: 'n_2' })
    expect(parseEmbed('doc=d1')).toEqual({ doc: 'd1' })
    expect(parseEmbed('hello')).toBeNull()
  })

  it('finds embeds in markdown', () => {
    const md = `# PRD\n\n${embedSnippet({ doc: 'a', node: 'x' })}\n\ntext\n\n${embedSnippet({ doc: 'b' })}\n\n\`\`\`js\ndoc: no\n\`\`\``
    expect(findEmbeds(md)).toEqual([{ doc: 'a', node: 'x' }, { doc: 'b' }])
  })

  it('lists embeddable nodes, API first, no free arrows', () => {
    const nodes = [
      makeNode({ kind: 'shape', shape: 'process', label: 'Process' }, { x: 0, y: 0 }, 's'),
      makeNode({ kind: 'arrow' }, { x: 0, y: 0 }, 'a'),
      makeNode({ kind: 'api' }, { x: 0, y: 0 }, 'api'),
    ]
    expect(embeddable(nodes).map((i) => i.node.id)).toEqual(['api', 's'])
    expect(embeddable(nodes)[0]).toMatchObject({ label: 'Create new user', type: 'API contract' })
  })
})

describe('embed path with spaces (review finding C1)', () => {
  it('parseEmbed reads the path to the end of the line', () => {
    expect(parseEmbed('doc: flows/New editor.canvas.json\nnode: a')).toEqual({ doc: 'flows/New editor.canvas.json', node: 'a' })
    expect(parseEmbed('doc: docs/plan ü.canvas.json  ')).toEqual({ doc: 'docs/plan ü.canvas.json' })
  })
})
