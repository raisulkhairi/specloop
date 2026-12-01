import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { DocEmbed } from '../DocEmbed'
import { findEmbeds, type EmbedRef } from '../../lib/embed'
import { Plugin } from '@tiptap/pm/state'
import { Fragment, Slice } from '@tiptap/pm/model'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    canvasEmbed: { insertCanvasEmbed: (ref: EmbedRef) => ReturnType }
  }
}

function EmbedView({ node, selected }: ReactNodeViewProps) {
  const ref: EmbedRef = { doc: node.attrs.doc, ...(node.attrs.node ? { node: node.attrs.node } : {}) }
  return (
    <NodeViewWrapper className={`doc-embed ${selected ? 'is-selected' : ''}`} data-drag-handle="">
      <DocEmbed embed={ref} />
    </NodeViewWrapper>
  )
}

/**
 * A canvas (Editor) element embedded in a Doc. Only stores the `doc`/`node` reference;
 * its contents are always read fresh from the source Editor file.
 */
export const CanvasEmbed = Node.create({
  name: 'canvasEmbed',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      doc: { default: null, parseHTML: (el) => el.getAttribute('data-doc'), renderHTML: (a) => ({ 'data-doc': a.doc }) },
      node: { default: null, parseHTML: (el) => el.getAttribute('data-node'), renderHTML: (a) => (a.node ? { 'data-node': a.node } : {}) },
    }
  },
  parseHTML() { return [{ tag: 'div[data-canvas-embed]' }] },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes({ 'data-canvas-embed': '' }, HTMLAttributes)] },
  addNodeView() { return ReactNodeViewRenderer(EmbedView) },

  addCommands() {
    return {
      insertCanvasEmbed: (ref) => ({ commands }) =>
        commands.insertContent({ type: this.name, attrs: { doc: ref.doc, node: ref.node ?? null } }),
    }
  },

  // paste "embed code" (copied from the canvas) → becomes an embed directly
  addProseMirrorPlugins() {
    const type = this.type
    return [new Plugin({
      props: {
        handlePaste(view, event) {
          const text = event.clipboardData?.getData('text/plain') ?? ''
          if (!/^\s*```embed[\s\S]*```\s*$/.test(text)) return false
          const refs = findEmbeds(text.trim() + '\n')
          if (!refs.length) return false
          const nodes = refs.map((r) => type.create({ doc: r.doc, node: r.node ?? null }))
          view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.from(nodes), 0, 0)).scrollIntoView())
          return true
        },
      },
    })]
  },
})
