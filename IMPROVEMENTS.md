# Improvement Plan: Doc Editor

This document lists improvements for the rich-text Doc editor (Tiptap): `src/pages/DocPage.tsx` and `src/components/doc/`.
Ordered from most to least urgent. Tick `[x]` when done.

Status as of 28 Nov 2026: a Doc is a Markdown file in `.specsight/` edited through a rich-text editor (Tiptap). Two-way conversion lives in `src/lib/docMarkdown.ts`.

---

## 1. Fixes

### 1.1 Table controls
- [x] Context menu when the cursor is inside a table (`src/components/doc/TableMenu.tsx`):
  - add row above / below
  - add column left / right
  - delete row / column / whole table
  - merge and split cells
  - toggle the header row
- **Current problem:** tables can only be inserted. New rows can only be added with Tab in the last cell, and columns can't be added at all.
- **Technical notes:** the commands already exist in `TableKit` (`addRowAfter`, `addColumnBefore`, `deleteTable`, `mergeCells`, `toggleHeaderRow`, …). Only the UI needs building. Can use `@tiptap/extension-bubble-menu` (already installed) with `shouldShow` = `editor.isActive('table')`.

### 1.2 Pasting from Google Docs / Word
- [x] Strip black/white text colors and default backgrounds when pasting external HTML (`src/lib/pasteClean.ts`).
- [x] **Ctrl+Shift+V** shortcut for "Paste without formatting" (built into ProseMirror: Shift while pasting = plain text).
- **Current problem:** the `Color` extension picks up `style="color: #000"` from the source, making text nearly invisible in the dark theme.
- **Technical notes:** use `editorProps.transformPastedHTML` to clean default `color`, `background`, `font-family`, and `font-size` in `pt`. Keep colors the user actually chose.

## 2. Core features

### 2.1 Images in Docs
- [ ] Insert images by paste (Ctrl+V), drag-and-drop, or a toolbar button.
- [ ] Resize images by dragging a corner, set alignment (left/center/right), and add a caption.
- **Technical notes:** store images in `.specsight/assets/` (`saveImage` in `src/lib/imageStore.ts`) and write them in Markdown as `![caption](assets/<id>)`; `detectUnsupported` and the Markdown conversion need updating so images are no longer treated as unsupported content. Use `@tiptap/extension-image` with a node view for resizing.

### 2.2 Quick menus
- [ ] **`/` menu** (slash command) like Notion: type `/` to pick a heading, list, table, code block, divider, embed, image.
- [ ] **Floating toolbar** above selected text: bold, italic, underline, link, color.
- **Technical notes:** use `@tiptap/suggestion` for the `/` menu and `BubbleMenu` from `@tiptap/react/menus` for the floating toolbar.

### 2.3 Doc export
- [ ] **PDF**: via a print stylesheet (`window.print()`) with a light theme.
- [ ] **Word (.docx)**: HTML-to-docx conversion (e.g. the `docx` or `html-docx-js` library).
- [ ] Canvas embeds in the export are rendered as SVG/PNG images (`src/lib/svgExport.ts` already exists).

---

## 3. Nice-to-haves

### 3.1 Automatic table of contents
- [ ] Side panel listing Headings 1–3. Click a heading to jump to its section; the section being read is highlighted.
- **Technical notes:** use `@tiptap/extension-table-of-contents` or read `heading` nodes from `editor.state.doc`.

### 3.2 Find & replace
- [ ] **Ctrl+F**: find text, highlight all matches, jump to the previous/next match.
- [ ] **Ctrl+H**: replace one or all matches.
- **Technical notes:** a ProseMirror plugin with decorations to highlight matches.

### 3.3 Version history
- [x] The server keeps the last 20 versions of each file in `.specsight/.history/<path>/`.
- [ ] A version list with save times, preview, and a "Restore this version" button (restoring is still manual today).

### 3.4 White paper mode
- [ ] Doc display option: dark (current) or white paper like a printed document.
- [ ] White mode is also used as the print/PDF style (see 2.3).

### 3.5 Miscellaneous (optional)
- [ ] Line height and paragraph spacing (`LineHeight` from `TextStyleKit`, currently disabled).
- [ ] Paragraph indentation (Tab / Shift+Tab outside lists).
- [ ] Superscript / subscript.
- [ ] **Ctrl+K** shortcut for links (currently only via the toolbar button).
- [ ] Character count and estimated reading time in the footer.
- [ ] Comments on selected text.

---

## Suggested order of work

1. **2.1 → 2.2**: the features most noticeable while writing
2. **2.3**: export
3. **3.x**: as needed
