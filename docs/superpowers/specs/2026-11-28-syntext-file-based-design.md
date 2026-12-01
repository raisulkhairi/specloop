# File-based Syntext + `syntext` skill

Date: 28 Nov 2026 · Status: draft, awaiting approval

## Purpose and rationale

Syntext is used by developers who build projects with vibe coding. They want to see visually whether everything Claude builds matches the intended flow: flows, PRDs, API contracts, ERDs, design system, and so on. Syntext is a personal tool that runs on localhost, not a hosted application.

The desired flow:

1. The developer only keeps the **`syntext` skill** in their project (`.claude/skills/syntext/`).
2. The skill sets up Syntext on the developer's device: clone the repo, install, build, then run the server for that project.
3. The developer asks Claude to create flows, PRDs, a design system, and so on. Claude writes them as files in `.syntext/` in the developer's project, following the guide in the skill.
4. The developer opens Syntext in the browser, views the result, and can edit it (move nodes, add comments, type in a Doc). Edits are saved back to the files so Claude can read them.

Current obstacle: all Syntext data is stored in the browser (localStorage and IndexedDB). As a result Claude cannot write it, the data is not tracked by git, and the data is lost when the browser is cleared.

## Goals

- Single source of truth: files in `<project root>/.syntext/`. The browser no longer stores documents in localStorage or IndexedDB.
- Two-way sync:
  - File changes by Claude show up in the browser immediately without a refresh.
  - Edits in the browser are saved to files.
- A file format that is easy for Claude to write and easy to read in a git diff.
- A `syntext` skill that can:
  - install and update Syntext on the device,
  - run the server for the currently open project,
  - teach Claude the file format and how to structure the content.
- All existing editor features (canvas, Doc, embed, comments, presentation, export) keep working.

## Non-goals

- Hosting, accounts, multi-user, or real-time collaboration between people.
- AI integration inside Syntext. The Terminal and Syntext Agent have been removed and are not coming back. Claude works from outside, through files.
- Distribution as an npm package.
- New node types (for example color swatches for a design system). A design system is written as a Doc containing token tables and code blocks.
- Automatic Mermaid conversion at the file level. Mermaid remains available through paste and Import in the editor.
- Migration of old data from localStorage/IndexedDB. The old data was only experimental, so Syntext starts clean (developer's decision).

## Anti-goals (failure even if it technically works)

- **Edits silently lost.** The developer's edits in the browser or Claude's changes to a file are lost without notice.
- **Files changed without being edited.** Opening a file in the browser rewrites it without any edit, filling the git diff with noise. Markdown written by Claude must also not be reformatted just because the file was opened. Reformatting when the developer actually edits is allowed; see the Doc section.
- **Format too complicated for Claude.** Claude has to guess React Flow internal data (`measured`, `internals`, precise positions) for the diagram to render.
- **Developer's project gets dirty.** Syntext leaves `node_modules`, build output, or runtime files that end up committed.

## Constraints

- Requires Node.js and git on the developer's device. The `raisulkhairi/specloop` repo must be clonable.
- One server serves one project. Several projects can run at the same time on different ports.
- Built on top of the existing code: React + Vite + zustand in the browser, Express in `server/`, pure logic in `src/lib` and `shared/` along with their Vitest tests.

## Approaches considered

1. **Local server as file owner (chosen).** An Express server reads and writes `.syntext/`, watches for file changes, then notifies the browser over SSE. The browser loads and saves files through the server API.
   - Pros: works in every browser, has live reload, and there is only one source of truth.
   - Cons: `useDocStore` persistence has to be replaced, and conflict rules are needed.
2. **Browser reads the folder directly (File System Access API).** Rejected because:
   - it only works in Chrome/Edge,
   - it has to ask for folder permission every session,
   - there are no file change events, so live reload from Claude is slow and fragile.
3. **Keep localStorage, synced to files.** Rejected because the data lives in two places at once, is prone to clashes, and it is unclear which one is correct.

The developer chose approach 1.

## Developer decisions

- Approach 1: local server as file owner.
- Doc edits may reformat the whole `.md` file. Unsupported content must be warned about and confirmed before saving.
- Claude writes files directly. The safeguards are the "re-read before editing" guidance in the skill and the `.history/` backups on the server.
- Old browser data is not migrated.
- Editing in the browser is possible, and the result is saved to files.
- The developer only keeps the skill. The skill clones and sets up Syntext on the device.
- The following proposals are approved:
  - data in `.syntext/` in the developer's project,
  - clone once per device in `~/.syntext/app`,
  - server run per project,
  - skill contains content guidance.
- Doc format: **Markdown + HTML snippets**. See the Doc section below.

## Design

### 1. `.syntext/` folder structure

```
<project root>/.syntext/
  .gitignore              # contains: .runtime.json and .history/
  .runtime.json           # port & pid of the running server (not committed)
  .history/               # backups of previous versions per file (not committed)
  assets/                 # images: <imageId>.<ext>
  <folder>/…              # Explorer folder = folder on disk, can be nested
    login.canvas.json     # Editor file (canvas)
    prd-auth.md           # Doc file
```

- Folders in the Explorer are the same as folders on disk. The Explorer root is the same as `.syntext/`, excluding `assets/` and `.history/`.
- The file type is determined by its extension: `*.canvas.json` is a canvas, `*.md` is a Doc. Other files are ignored and not shown.
- The name shown in the Explorer is the file name without the extension. Renaming in the Explorer means renaming the file on disk.
- The **document ID** is the path relative to `.syntext/` with `/` as the separator, for example `flows/login.canvas.json`. This ID is used in URLs (`#/f/<path>`) and in embeds (`doc: flows/login.canvas.json`).
- The project name shown in the UI is the name of the developer's project root folder.
- The Home page (project list) and the multi-project concept in the store are removed, because one server equals one project. Templates remain available when creating a new canvas file.

### 2. Canvas file format (`*.canvas.json`)

```json
{
  "syntext": 1,
  "name": "Login",
  "nodes": [
    { "id": "start", "type": "shape", "data": { "shape": "terminal", "label": "Start" } },
    { "id": "input", "type": "shape", "data": { "shape": "io", "label": "Input email & password" } },
    { "id": "valid", "type": "shape", "data": { "shape": "decision", "label": "Valid?" } }
  ],
  "edges": [
    { "id": "e1", "source": "start", "target": "input" },
    { "id": "e2", "source": "input", "target": "valid" }
  ]
}
```

- **The schema follows the existing `AppNode` and `AppEdge`**, but is loosened for authors:
  - `position`, `width`, and `height` may be omitted.
  - Missing `data` fields get default values using the same logic as `makeNode` (color, shape size, table/API/tree/sequence height from their content).
  - Edges without a `type` use `floating`. Edge style follows `DEFAULT_EDGE_STYLE`.
- **Normalization on load** is done by a tested pure function in `src/lib`, for example `normalizeCanvas(raw) → { nodes, edges, warnings, needsLayout }`.
  - Duplicate IDs, edges to nonexistent nodes, and invalid values are cleaned up.
  - Every fix is recorded as a warning.
- **Auto layout.** If any node has no `position`, the browser runs `autoLayout` after the nodes are measured. Only nodes without a position are laid out; nodes that already have a position are not moved. The result is then saved to the file. This is the only automatic write without an edit from the developer, and it happens only once.
- **On save, the file stays compact** (my decision, from a reviewer question):
  - Fields whose value equals the normalized default are not written. So a minimal file written by Claude does not bloat after the developer moves one node; only `position` and fields that were actually changed are added.
  - Heights of content-sized nodes (table, api, tree, sequence) are **always recomputed from their content on load** and are not saved. Widths and heights manually resized by the developer are still saved.
  - Transient fields are dropped: `selected`, `dragging`, `measured`, `internals`, `resizing`.
  - Positions are rounded to integers.
  - JSON is pretty-printed with 2-space indentation and a stable key order, to keep git diffs small.
- **Node IDs** should be readable (`start`, `login_api`), since they are used by embeds (`node:`) and element links. New nodes created in the browser still use `uid()`.
- Comments, frames, swimlanes, and all other node types are stored in the same file, as is.
- **Images:** `data.imageId` refers to `assets/<imageId>.<ext>`. Uploading and pasting images in the browser writes to `assets/` through the API. JSON export still embeds images as base64. JSON import writes its images to `assets/`.

### 3. Doc format (`*.md`)

- The content is GFM Markdown: headings, lists, checklists, tables, quotes, links, and code blocks.
- Canvas embeds use the existing block:

  ````
  ```embed
  doc: flows/login.canvas.json
  node: valid
  ```
  ````

- Formatting that Markdown lacks is written as **HTML snippets inside Markdown**:
  - text color and highlight: `<span style="color:#ef4444">…</span>`, `<mark style="background:#fde68a">…</mark>`,
  - font size: `<span style="font-size:18px">…</span>`,
  - paragraph or heading alignment: `<p align="center">…</p>`.
  The builder chooses the exact form, as long as it can be read both ways.
- **Two-way conversion.** Markdown to editor HTML uses `marked`, extending `src/lib/docHtml.ts`. Editor HTML to Markdown uses a library of the builder's choice (for example `turndown` with extra rules for embed, taskList, tables, and the HTML snippets above). Both are tested pure functions.
- **Save rules** (developer's decision):
  - A Doc is only written to disk after the developer actually edits it. Opening a Doc without editing writes nothing.
  - When the developer edits, the whole file may be re-serialized. The Markdown style written by Claude (list markers, table padding, escaping) may change on the first save.
  - For Markdown without special formatting, md → html → md is expected to be stable. Round-trip tests cover the common cases: headings, lists, checklists, tables, code blocks, embeds, links.
  - **Unsupported content must not be silently lost.** When a Doc is opened, the conversion detects content the editor cannot represent (for example HTML outside the agreed snippets, footnotes, Markdown images). If there is any, the Doc shows a warning naming the affected parts. The first save must be confirmed by the developer; without confirmation, the file is not written. The detection function is tested.
- All Doc toolbar features remain. The `format: 'html'` field and the old Markdown conversion are no longer needed.

### 4. Server (`server/`)

- **How to run:** `npm start -- --dir <path to .syntext>`, or the `SYNTEXT_DIR` env var.
  - If `--dir` is not given, `./.syntext` in the working directory is used.
  - The folder is created if it does not exist, including `.syntext/.gitignore`.
- **Port:** default 8787. If it is already in use, the next free port is used. The URL in use is printed to the console and written to `.syntext/.runtime.json` (`{ port, pid, dir }`) so the skill can detect an already running server.
- **Local access only:** the server only listens on `127.0.0.1` and rejects non-local hosts or origins. The `isLocalRequest` check that used to live in `server/bridge.ts` can be reused.
- **Path safety:** every path must be inside `--dir`. Reject `..`, absolute paths, and symlinks that escape the folder.
- **API** (the exact shape is the builder's decision):
  - `GET /api/tree`: list of folders and files with type, name, `mtime`, and version (content hash).
  - `GET /api/file?path=`: file content with its version.
  - `PUT /api/file?path=` with `baseVersion`: write a file. If the version on disk already differs, the server responds `409` with the latest content.
  - Explorer operations: create folder, rename or move file/folder, delete.
  - `GET/PUT /api/assets/<file>`: images.
  - `GET /api/events` (SSE): `changed`, `added`, `removed`, `renamed` events per path, coming from the watcher.
  - `GET /api/info`: `{ dir, project, version }`. Used by the skill and the UI.
- **Watcher:** the builder chooses recursive `fs.watch` or `chokidar`.
  - Events from the server's own writes are ignored, by matching hashes.
  - Bursts of events are coalesced (debounce).
- **Atomic writes:** write to a temporary file, then `rename`, so Claude or the browser never reads a half-written file.
- **Version backups (`.history/`)** (developer's decision): before a file changes, the server saves its previous content to `.syntext/.history/<path>/<timestamp>`. This applies to writes from the browser as well as external changes detected by the watcher. For external changes, the server uses the last content it knows from its cache. The goal is that developer edits overwritten by Claude can still be recovered. The server keeps at most the last 20 versions per file (my decision). Recovery is manual (the developer or Claude copies from `.history/`); a recovery UI is not required.
- **Production:** the server serves `dist/`. When developing Syntext itself, `npm run dev` runs Vite (proxying `/api` to the server) and the server with `--dir` pointing at an example folder inside the repo, for example `examples/.syntext`.

### 5. Browser

- **New store.** `useDocStore` no longer uses `persist` to localStorage. The tree and document contents come from the API.
  - State per open document: content, `baseVersion`, and a `dirty` flag.
  - Undo/redo and clipboard stay in memory.
- **Images.** `imageStore` (IndexedDB) is replaced by the assets API.
- **Saving.** Debounced autosave (currently 400 ms) calls `PUT` with `baseVersion`.
- **External changes** (SSE events for the currently open file):
  - If there are no unsaved edits: reload the file content. Selection and viewport are preserved as far as possible, and the undo stack is reset.
  - If there are unsaved edits, or `PUT` is answered with `409`: **the version on disk wins**. The browser loads the disk version and shows a toast saying the file was changed externally and the latest edits were not saved. Before being discarded, the local edits are copied to the clipboard as JSON or Markdown so they are not lost without a trace. (My decision; see the Builder decisions section.)
- **Explorer** shows the tree from `/api/tree` and updates from SSE. Files added by Claude appear immediately.
- **Invalid files.** Files that fail to parse (broken JSON) are not overwritten. The editor shows an error message with its location, and the file can only be edited after it is fixed. Normalization warnings are shown as a toast or a small panel.
- **Embeds and links** (my decision, from a reviewer question):
  - Embeds (`doc:`) use the file path.
  - Element links become **relative**: `#/f/<path>?node=<id>`. What is copied to the clipboard is still the full URL so it can be opened in the browser, but what is stored in comments and Docs is the relative form or the existing `@[Label](id)` token. The port and origin can change every time the server runs, so the origin must not be stored.
  - Old links in the `#/p/<project>/<file>?node=` format are still recognized when pasted. Their origin is ignored, then they are matched to a file in this project if one exists.
  - When a file is renamed or moved through the Explorer, the server updates all references to the old path in the same operation: `doc:` and element links in all `*.md` files, and element links inside comments in all `*.canvas.json` files. If a file is renamed outside Syntext (by Claude or git), references are not updated automatically; broken embeds are flagged as they are now.
- **Old data.** localStorage and IndexedDB contents from previous versions are ignored and not migrated (developer's decision).

### 6. `syntext` skill

- **Skill source** lives in this repo: `skill/syntext/SKILL.md` along with reference files. The developer copies it to `<project>/.claude/skills/syntext/`. The README explains how, for example with a single `curl` or `git` command that copies the skill folder from GitHub.
- **Skill triggers:** the developer asks for a flow, flowchart, process flow, sequence, ERD, API contract, PRD, spec, design system, or "show it in Syntext".
- **SKILL.md contents (brief) and reference files:**
  1. **Setup.**
     - If `~/.syntext/app` does not exist: `git clone`, then `npm ci` and `npm run build`.
     - If it already exists: `git pull`, then reinstall and rebuild only if something changed.
     - First check that Node and git are available.
  2. **Run.**
     - If `.syntext/.runtime.json` points to a server that is still alive (`/api/info` matches the project dir), use that server.
     - Otherwise, run `npm start -- --dir <root>/.syntext` in the background and tell the developer its URL.
  3. **Writing content.** The `*.canvas.json` schema per node type, with minimal examples for shape, edge, sequence (Mermaid source in `data`), table/ERD, api, tree, swimlane, frame, code, sticky, comment. Plus the Doc and embed format.
  4. **Recipes.** Feature flow, PRD (sections, plus embedded flow and API contract), design system (a Doc with token tables for color, typography, spacing, and components), ERD from a schema, API contract from routes in the code.
  5. **Safe editing rules** (developer's decision): re-read the file right before editing and do not use content from an earlier read, since the developer may have just edited it in the browser. If a developer edit gets overwritten, the previous version can be retrieved from `.syntext/.history/`.
  6. **Verification.**
     - After writing, check that the file is valid via `GET /api/file`, or with a check command from the server (for example `npm run check -- --dir …`) that runs `normalizeCanvas` and reports warnings.
     - Then ask the developer to look at it in the browser.
- **Content guidance** is moved over from the old agent prompt (`server/prompt.ts` in commit `f7e5350`): basic flowchart shapes, meaningful colors, when to use sequence/swimlane/ERD/frame, and short labels. All of it adapted for writing files instead of calling tools.

## Left to the builder

- The watcher library, HTML ↔ Markdown conversion, and the exact shape of the API endpoints.
- The exact form of the HTML snippets for color, size, and alignment in `.md`, as long as the round-trip is tested.
- How to organize the new store code: split `useDocStore` or create a separate file store.
- UI details for file errors, normalization warnings, and conflict toasts.
- The file check command for the skill.

## Builder decisions (for the developer to review)

- **Conflicts in the browser:** the version on disk wins. Overwritten local edits are copied to the clipboard and announced with a toast.
- **Compact canvas files:** defaults are not saved, and heights of content-sized nodes are recomputed on load.
- **Relative element links,** updated on rename through the Explorer (in `.md` and in canvas comments).
- **`.history/`:** at most 20 versions per file, recovered manually.
- **Home and multi-project:** removed, because one server equals one project.
- **Clone and runtime file locations:** clone in `~/.syntext/app`, runtime file in `.syntext/.runtime.json` (gitignored by `.syntext/.gitignore`).
- **Port:** 8787, or the next free port.
- **Skill source location:** `skill/syntext/` in this repo, copied manually to the developer's project.
