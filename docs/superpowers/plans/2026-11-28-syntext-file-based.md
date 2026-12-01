# File-based Syntext + `syntext` skill — Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Syntext data moves from localStorage/IndexedDB to files in `<project>/.syntext/`. A local server reads, writes, and watches those files. The browser views and edits the files through an API. The `syntext` skill sets up and runs Syntext, then teaches Claude the file format.

**Architecture:** An Express server owns the `.syntext/` folder. It provides REST for the file tree, file contents (with a hash-based version, and 409 on conflict), Explorer operations, and assets. Changes from the watcher are sent over SSE. File ↔ editor state conversion is written as pure functions in `src/lib` (canvas and Markdown) and `shared/` (reference rewriting). The browser store loses `persist`, projects, and folders. One server serves one project, and its URL is `#/f/<path>`.

**Tech Stack:** React 19, Vite 8, zustand 5, @xyflow/react 12, Tiptap 3, marked 18, turndown (new), Express 5, Node ≥ 20 (`fs.watch` recursive), Vitest 5, tsx.

**Spec:** `docs/superpowers/specs/2026-11-28-syntext-file-based-design.md`

## Global Constraints

- All UI text and code comments follow the existing code style and language.
- The server only listens on `127.0.0.1`. Requests with a non-local host or origin are rejected with 403 (`isLocalRequest` from `git show f7e5350:server/bridge.ts`).
- Default port 8787. If it is taken, try the next port.
- A document ID is the path relative to `.syntext/` with `/` as the separator, for example `flows/login.canvas.json`.
- The file kind is determined by the extension: `*.canvas.json` for canvases and `*.md` for Docs. Other files, `assets/`, `.history/`, and dot-prefixed files do not appear in the tree.
- `.syntext/.gitignore` contains exactly two lines: `.runtime.json` and `.history/`.
- `.runtime.json` contains `{ "port": number, "pid": number, "dir": string }`.
- Backups are stored in `.syntext/.history/<path>/<timestamp>`, at most 20 per file.
- Canvas files are written with `JSON.stringify(obj, null, 2) + '\n'` and a stable key order. Positions are rounded to integers.
- Opening a file without editing must not write anything. The only exception is automatic layout for nodes without a `position`.
- There is no migration of old localStorage/IndexedDB data.
- The only new dependencies are `turndown` and `@types/turndown`, plus `concurrently` as a devDependency for `npm run dev`. Any other library needs a justification in the commit.
- Every commit ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work on the `feat/file-based` branch, not on `main`.
- Before every commit, `npm run typecheck`, `npm test`, and `npx oxlint` must pass. The only exception: typecheck may be red in the Task 7 commit, because Task 8 fixes the components that use it.

## Review Focus

1. **Opening without editing.** Opening a canvas file written by Claude (minimal, without defaults) or a `.md` and then closing it must not change the file, even if there are comments moved closer by `followTargets` or refs pruned by `pruneRefs`. Tested in Task 1 and Task 8.
2. **Claude writes while there are unsaved edits.** The disk version wins, local edits go to the clipboard, and a toast appears. There must be no follow-up `PUT` that overwrites Claude's write. Tested in Task 7 (`decideOnExternalChange`).
3. **Paths with spaces, unicode, or nested folders.** These paths must work in the URL hash, in API queries, in embed `doc:`, and on rename. Tested in Task 3 and Task 4.
4. **Broken JSON from Claude.** The file is never overwritten. The editor shows the error line/column and recovers on its own once the file is fixed (SSE event). Tested in Task 1 (error location) and Task 7 (`invalid` status is never saved).
5. **Renaming a folder that contains referenced files.** Every `doc:` and `#/f/` link to files in that folder is updated too, including links to nodes. Tested in Task 4.

---

### Task 1: Canvas file format (`normalizeCanvas` / `serializeCanvas`)

**Files:**
- Create: `src/lib/canvasFile.ts`
- Test: `src/lib/canvasFile.test.ts`

**Interfaces:**
- Produces:
  - `type CanvasFile = { syntext: 1; name: string; nodes: unknown[]; edges: unknown[] }`
  - `parseCanvasText(text: string): { ok: true; raw: unknown } | { ok: false; error: string; line: number; column: number }`
  - `normalizeCanvas(raw: unknown, fallbackName: string): { name: string; nodes: AppNode[]; edges: AppEdge[]; warnings: string[]; needsLayout: string[] }`. `needsLayout` holds the ids of nodes that have no `position`.
  - `serializeCanvas(c: { name: string; nodes: AppNode[]; edges: AppEdge[] }): string`
  - `CONTENT_SIZED: ReadonlySet<AppNode['type']>` = `table`, `api`, `tree`, `sequence`

Normalization rules:
- `data` defaults follow `makeNode` in `src/lib/nodeFactory.ts`. Split the per-type default logic into a `defaultData(type, partial)` function used by both `makeNode` and normalization. `makeNode` still passes the old tests.
- A node without `position` gets `{x:0,y:0}` and goes into `needsLayout`.
- The height of `CONTENT_SIZED` nodes is always recomputed (`tableSize`, `apiSize`, `treeSize`, `sequenceSize`).
- Sequence: if `data.source` is a string, `data` is built from `parseSequence(source)`. If parsing fails, add a warning and use `DEFAULT_SEQUENCE_SOURCE`.
- Comment: `data.text` becomes `thread: [{ id: 'm1', text, at: Date.now() }]`.
- Missing IDs are generated deterministically:
  - table column: `c_<name>`,
  - lane: `<nodeId>_l<i+1>`,
  - API response: `<nodeId>_r<i+1>`,
  - edge: `e_<source>_<target>`, plus `_2`, `_3`, and so on if it already exists.
- Unknown types, duplicate node ids, and edges to missing nodes are dropped. Each drop adds one warning that names the id.
- Edges without a `type` use `'floating'`.
- The final result is passed through `pruneRefs`.

Serialization rules:
- Drop `selected`, `dragging`, `measured`, `internals`, `resizing`.
- Drop `width` and `height` equal to the default size for that node's data. For `CONTENT_SIZED`, `height` is always dropped.
- Drop `data` keys that are deep-equal to the type's default. Identity keys are kept: `shape` for shapes and `orientation` for swimlanes.
- Drop edge `type: 'floating'` and edge `data` keys equal to `DEFAULT_EDGE_STYLE`.
- Node key order: `id, type, position, width, height, data`. Edge key order: `id, source, target, sourceHandle, targetHandle, type, label, data`.

- [ ] **Step 1: Write the failing tests**

```ts
const MIN = { syntext: 1, name: 'Login', nodes: [
  { id: 'start', type: 'shape', data: { shape: 'terminal', label: 'Start' } },
  { id: 'valid', type: 'shape', data: { shape: 'decision', label: 'Valid?' } },
], edges: [{ id: 'e1', source: 'start', target: 'valid' }] }

it('minimal file: defaults filled in, nodes without a position go into needsLayout', () => {
  const c = normalizeCanvas(MIN, 'x')
  expect(c.nodes[0]).toMatchObject({ width: SHAPE_SIZE.terminal.width, data: { color: SHAPES.terminal.color } })
  expect(c.needsLayout).toEqual(['start', 'valid'])
  expect(c.edges[0].type).toBe('floating')
})
it('serialize(normalize(minimal file)) only adds position', () => {
  const c = normalizeCanvas(MIN, 'x')
  const placed = c.nodes.map((n, i) => ({ ...n, position: { x: i * 10.4, y: 0 } }))
  const out = JSON.parse(serializeCanvas({ ...c, nodes: placed }))
  expect(out.nodes[1]).toEqual({ id: 'valid', type: 'shape', position: { x: 10, y: 0 }, data: { shape: 'decision', label: 'Valid?' } })
  expect(out.edges[0]).toEqual({ id: 'e1', source: 'start', target: 'valid' })
})
it('stable: serialize ∘ normalize ∘ parse is the identity on serialize output', () => {
  const once = serializeCanvas(normalizeCanvas(MIN, 'x'))
  expect(serializeCanvas(normalizeCanvas(JSON.parse(once), 'x'))).toBe(once)
})
it('table height is recomputed and not saved; a manually resized width is kept', () => { /* 3-column table, height:999, width:400 → height = tableSize(...).height; serialize has no height, has width:400 */ })
it('table without column ids → c_<name>; edge sourceColumn to c_user_id stays valid', () => {})
it('sequence from Mermaid source', () => { /* data:{source:'actor A\nA->>B: hi'} → participants.length 2 */ })
it('comment from text → thread with one message id m1', () => {})
it('duplicate id, edge to missing node, unknown type → dropped + warning naming the id', () => {})
it('parseCanvasText reports the line & column of broken JSON', () => {
  expect(parseCanvasText('{\n  "a": 1,\n  oops\n}')).toMatchObject({ ok: false, line: 3 })
})
it('every template (TEMPLATES) round-trips without losing nodes/edges', () => {})
```

- [ ] **Step 2: Run and confirm it fails**: `npx vitest run src/lib/canvasFile.test.ts`. Must FAIL because the module does not exist yet.
- [ ] **Step 3: Implement `src/lib/canvasFile.ts`** and refactor `defaultData` in `nodeFactory.ts`. For `parseCanvasText`, compute the line/column from the position in the `SyntaxError` message (V8: `at position N`, and `line N column M` on Node 24).
- [ ] **Step 4: Run `npm test`.** All tests must PASS, including the old `nodeFactory`/`comments`/`layout` tests.
- [ ] **Step 5: Commit**: `feat: canvas file format (normalize/serialize)`

---

### Task 2: Doc Markdown ↔ editor HTML format

**Files:**
- Create: `src/lib/docMarkdown.ts`
- Modify: `src/lib/docHtml.ts`. Move its contents into `docMarkdown.ts`, then delete `docHtml.ts` and its test. Move its old test cases into the new test.
- Test: `src/lib/docMarkdown.test.ts`
- Modify: `package.json` (add `turndown`, `@types/turndown`)

**Interfaces:**
- Produces:
  - `markdownToHtml(md: string): string`
  - `htmlToMarkdown(html: string): string`
  - `detectUnsupported(md: string): { kind: string; line: number; snippet: string }[]`
  - `relativizeElementLinks(href: string): string`, from Task 3, used here

Supported HTML snippets, exactly as written by `htmlToMarkdown` and read by `markdownToHtml`:
- color: `<span style="color:#rrggbb">…</span>`
- highlight: `<mark style="background:#rrggbb">…</mark>`
- size: `<span style="font-size:18px">…</span>`. Color and size are merged into one `style`, in the order `color` then `font-size`.
- alignment: `<p align="center|right|justify">…</p>` and `<h1-6 align="…">…</h1-6>`. Content inside these tags is written as inline Markdown.

`htmlToMarkdown` rules:
- Use turndown with `headingStyle: 'atx'`, `bulletListMarker: '-'`, `codeBlockStyle: 'fenced'`.
- Extra rules:
  - `div[data-canvas-embed]` → `embedSnippet`,
  - `ul[data-type=taskList]` → `- [ ]` / `- [x]`,
  - tables → GFM, with the first row as the header,
  - `span[style]`, `mark`, and alignment → the snippets above,
  - absolute element link `href` → relative via `relativizeElementLinks`.

`detectUnsupported` uses `marked.lexer`. It reports:
- `html` tokens that are not one of the snippets above,
- Markdown images,
- footnotes `[^x]`,
- reference link definitions,
- setext headings and `<br>` lines are not reported.

- [ ] **Step 1: Write the failing tests**

```ts
const roundTrip = (md: string) => htmlToMarkdown(markdownToHtml(md))
it.each([
  ['# Title\n\nParagraph with **bold** and `code`.'],
  ['- one\n- two\n  - child'],
  ['1. a\n2. b'],
  ['- [ ] todo\n- [x] done'],
  ['| A | B |\n| --- | --- |\n| 1 | 2 |'],
  ['```ts\nconst a = 1\n```'],
  ['```embed\ndoc: flows/login.canvas.json\nnode: valid\n```'],
  ['[PRD](#/f/docs/prd%20auth.md)'],
  ['> quote'],
  ['<p align="center">Center</p>'],
  ['Text <span style="color:#ef4444">red</span> and <mark style="background:#fde68a">highlight</mark>.'],
])('stable round-trip: %s', (md) => { expect(roundTrip(md)).toBe(md) })
it('absolute element links are written as relative', () => {
  expect(htmlToMarkdown('<p><a href="http://localhost:8790/#/f/a.canvas.json?node=x">x</a></p>')).toBe('[x](#/f/a.canvas.json?node=x)')
})
it('detects unsupported content along with its line', () => {
  expect(detectUnsupported('ok\n\n![img](a.png)\n\n<div class="x">y</div>\n\ntext[^1]').map((u) => [u.kind, u.line]))
    .toEqual([['image', 3], ['html', 5], ['footnote', 7]])
  expect(detectUnsupported('<span style="color:#ef4444">a</span>')).toEqual([])
})
```

- [ ] **Step 2: Run and confirm it fails**: `npx vitest run src/lib/docMarkdown.test.ts`
- [ ] **Step 3: `npm i turndown @types/turndown`**, then implement `src/lib/docMarkdown.ts`. Match marked's HTML output to the HTML Tiptap produces for tables (`<table><tbody><tr><th><p>…`), so that parse → getHTML → markdown is consistent. Add one test that feeds in HTML from `editor.getHTML()` for a table.
- [ ] **Step 4: `npm test` must PASS.**
- [ ] **Step 5: Commit**: `feat: Doc markdown ↔ editor HTML conversion`

---

### Task 3: File references (relative element links, embeds, rewrite on rename)

**Files:**
- Create: `shared/refs.ts`, `shared/refs.test.ts`
- Modify: `src/lib/elementLink.ts` and its test

**Interfaces:**
- Produces (`shared/refs.ts`):
  - `filePathToHash(path: string): string`. Example: `flows/my login.canvas.json` → `#/f/flows/my%20login.canvas.json`, with each segment encoded and `/` kept.
  - `hashToFilePath(hash: string): string | null`, for `#/f/…` with or without `?node=`.
  - `rewriteRefs(text: string, from: string, to: string): string`. Replaces the path in `doc:` lines of `embed` blocks and in `#/f/<path>` links. If `from` is a folder (no known file extension), every path under `from/` gets the `to/` prefix instead. Other paths are left untouched, including paths that only share a prefix, for example `flow` vs `flows/`.
- Produces (`src/lib/elementLink.ts`, changed):
  - `type ElementRef = { doc: string; node: string }`. The `project` field is removed.
  - `elementLink(base: string, ref: ElementRef): string` produces `<base>#/f/<path>?node=<id>`.
  - `findElementLinks(text)` recognizes the `#/f/<path>?node=` format (with or without an origin) and the old `http…#/p/<project>/<file>?node=` format. The old format yields a `doc` that is an old file id, so it is treated as a link from another file.
  - `relativizeElementLinks(href: string): string`. An href with an `http(s)://localhost|127.0.0.1:*` origin containing `#/f/` is cut down to the `#/f/…` part. Other hrefs are returned unchanged.
  - `splitHash` and `replaceElementLinks` are unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
it('rewrite file: embed & link; similar prefixes untouched', () => {
  const md = '```embed\ndoc: flows/login.canvas.json\nnode: a\n```\n[x](#/f/flows/login.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)'
  expect(rewriteRefs(md, 'flows/login.canvas.json', 'auth/signin.canvas.json'))
    .toBe('```embed\ndoc: auth/signin.canvas.json\nnode: a\n```\n[x](#/f/auth/signin.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)')
})
it('rewrite folder: every file under it, not folders with the same prefix', () => {
  expect(rewriteRefs('doc: flows/a.canvas.json\n#/f/flows/b%20c.md #/f/flowsX/a.md', 'flows', 'diagrams'))
    .toBe('doc: diagrams/a.canvas.json\n#/f/diagrams/b%20c.md #/f/flowsX/a.md')
})
it('paths with spaces & unicode round-trip through the hash', () => {
  const p = 'docs/plan ü.md'
  expect(hashToFilePath(filePathToHash(p) + '?node=x')).toBe(p)
})
it('relativize only for local origins', () => {
  expect(relativizeElementLinks('http://127.0.0.1:8788/#/f/a.md')).toBe('#/f/a.md')
  expect(relativizeElementLinks('https://example.com/#/f/a.md')).toBe('https://example.com/#/f/a.md')
})
```

Also add `findElementLinks` cases for the new and old formats in `elementLink.test.ts`.

- [ ] **Step 2: Run and confirm it fails**: `npx vitest run shared/refs.test.ts src/lib/elementLink.test.ts`
- [ ] **Step 3: Implement.** `rewriteRefs` works per occurrence of an already-decoded path. Compare the decoded form, then write it back in the same form: encoded in links, raw in `doc:`.
- [ ] **Step 4: `npm test` must PASS.** The old `elementLink` caller (`src/components/Mention.tsx`) is patched temporarily so typecheck passes. Its final form is in Task 8.
- [ ] **Step 5: Commit**: `feat: relative file references and rewrite on rename`

---

### Task 4: File storage on the server

**Files:**
- Create: `server/files.ts`, `server/files.test.ts`, `shared/fileApi.ts` (the `TreeEntry` and `FileEvent` types, used by the server and the browser)

**Interfaces:**
- Consumes: `rewriteRefs` (Task 3)
- Produces (`createFileStore(root: string)` returns the following object):
  - `resolve(rel: string): string`. Throws `PathError` (status 400) for absolute paths, `..`, NUL bytes, dot-prefixed segments (except inside `assets/`), or a realpath that escapes the root.
  - `version(content: string | Buffer): string` = sha1 hex, first 12 characters.
  - `tree(): Promise<TreeEntry[]>`, with `TreeEntry = { path: string; kind: 'folder' | 'canvas' | 'doc'; name: string; mtime: number; version?: string }`. Sorted folders first, then by name with `localeCompare`. Names are written without the `.canvas.json`/`.md` extension.
  - `read(rel): Promise<{ content: string; version: string }>`. Throws `NotFound` (404).
  - `write(rel, content, baseVersion: string | null): Promise<{ version: string } | { conflict: { content: string | null; version: string | null } }>`. A conflict occurs when the version on disk ≠ `baseVersion`. `null` means the file must not exist yet. Writing backs up to history, then does `writeFile` to `<file>.syntext-tmp-<rand>` and `rename`. Parent folders are created if missing.
  - `mkdir(rel)`, `remove(rel)` (file or folder, recursive), and `move(from, to): Promise<{ rewritten: string[] }>`. `move` refuses if the destination already exists, then runs `rewriteRefs` on every other `*.md` and `*.canvas.json`. Rewrite writes also go through `write` (with backup).
  - `backup(rel, previous: string): Promise<void>`. Writes `.history/<rel>/<YYYYMMDD-HHmmss-SSS>`, then prunes down to the 20 most recent backups.
  - `known: Map<string, string>`, a cache of the last content per path. Used by the watcher (Task 5) to ignore its own writes and to make a backup before external changes.
  - `putAsset(name, data: Buffer)` and `readAsset(name)`. The name must match `/^[\w.-]+\.(png|jpe?g|gif|webp|svg|avif)$/i`.

- [ ] **Step 1: Write the failing tests** (using an `fs.mkdtemp` temp folder)

```ts
it('rejects paths outside the root, absolute, .., and symlinks pointing outside', async () => {
  for (const p of ['../x.md', '/etc/passwd', 'a/../../x.md', '.history/a', 'link-out/x.md']) await expect(() => s.resolve(p)).toThrow(PathError)
})
it('new write (baseVersion null) → version; again with null → conflict containing the disk content', async () => {})
it('write with a stale baseVersion → conflict, file unchanged', async () => {})
it('every overwrite makes a backup; at most 20 per file', async () => {
  for (let i = 0; i < 25; i++) v = (await s.write('a.md', `v${i}`, v) as { version: string }).version
  expect(await readdir(join(root, '.history/a.md'))).toHaveLength(20)
})
it('tree: only .canvas.json, .md, and folders; no assets/.history/dotfiles', async () => {})
it('moving a folder rewrites references in other files (md & canvas) and reports them', async () => {
  // flows/login.canvas.json, prd.md (embed flows/login.canvas.json), other.canvas.json (comment text '#/f/flows/login.canvas.json?node=a')
  expect((await s.move('flows', 'diagrams')).rewritten.sort()).toEqual(['other.canvas.json', 'prd.md'])
  expect((await s.read('prd.md')).content).toContain('doc: diagrams/login.canvas.json')
})
it('move to an existing destination → rejected', async () => {})
it('paths with spaces and unicode can be written, read, and moved', async () => {})
```

- [ ] **Step 2: Run and confirm it fails**: `npx vitest run server/files.test.ts`
- [ ] **Step 3: Implement `server/files.ts`** using only `node:fs/promises`, `node:path`, and `node:crypto`.
- [ ] **Step 4: `npm test` and `npm run typecheck` must PASS.**
- [ ] **Step 5: Commit**: `feat(server): .syntext file storage with versions, history, and rename`

---

### Task 5: HTTP API, SSE, and watcher

**Files:**
- Create: `server/app.ts`, `server/watch.ts`, `server/local.ts`, `server/app.test.ts`

**Interfaces:**
- Consumes: `createFileStore` (Task 4)
- Produces:
  - `isLocalRequest(req)` in `server/local.ts`, taken from `f7e5350:server/bridge.ts`.
  - `watchDir(store, onEvent: (e: FileEvent) => void): () => void` in `server/watch.ts`.
    - Uses `fs.watch(root, { recursive: true })` with a 150 ms debounce per path.
    - Events for paths in `.history/` or ending in `.syntext-tmp-*` are ignored.
    - Events for paths whose content matches the hash in `store.known` are also ignored (the server's own writes).
    - When the content changed, `store.backup(path, known)` is called and then the cache is updated.
  - `type FileEvent` (in `shared/fileApi.ts`) `= { type: 'changed' | 'added' | 'removed'; path: string; version?: string } | { type: 'renamed'; from: string; to: string; rewritten: string[] }`
  - `createApp({ store, info }): { app: Express; emit: (e: FileEvent) => void }` in `server/app.ts`. Every `/api/*` route is checked with `isLocalRequest` (403 on failure).

    | Route | Request | Response |
    |---|---|---|
    | `GET /api/info` | | `{ dir, project, version }` (`version` from `package.json`) |
    | `GET /api/tree` | | `TreeEntry[]` |
    | `GET /api/file?path=` | | `{ content, version }` or 404 |
    | `PUT /api/file?path=` | JSON `{ content, baseVersion }` | `{ version }`, or 409 `{ content, version }` |
    | `DELETE /api/file?path=` | | 204 |
    | `POST /api/folder` | `{ path }` | 201 |
    | `POST /api/move` | `{ from, to }` | `{ rewritten }`, then emit `renamed` |
    | `GET /api/assets/:name` | | the file, with `Cache-Control: max-age=31536000, immutable` |
    | `PUT /api/assets/:name` | raw body, max 20 MB | 201 |
    | `GET /api/events` | | SSE `data: <FileEvent JSON>\n\n`, ping every 20 seconds |

    `PathError` is answered with 400 and `NotFound` with 404, with an `{ error }` body.

- [ ] **Step 1: Write the failing tests.** Run the app on `listen(0, '127.0.0.1')` with a temp folder, then use `fetch`.

```ts
it('PUT then GET; stale PUT → 409 containing the latest content', async () => {})
it('non-local host → 403', async () => { expect((await fetch(url + '/api/tree', { headers: { host: 'evil.com' } })).status).toBe(403) })
it('path traversal → 400', async () => {})
it('external changes trigger SSE changed + a backup; writes through the API do not trigger SSE', async () => {
  // open an EventSource-like reader (fetch + reader), PUT a.md → wait 400ms with no event; writeFile directly → changed event with the new version; .history/a.md contains the old content
})
it('move emits renamed with the rewritten list', async () => {})
it('asset: PUT then GET returns the same bytes; invalid name → 400', async () => {})
```

- [ ] **Step 2: Run and confirm it fails**: `npx vitest run server/app.test.ts`
- [ ] **Step 3: Implement.** Use `express.json({ limit: '10mb' })` for the file routes and `express.raw({ type: '*/*', limit: '20mb' })` for assets.
- [ ] **Step 4: `npm test` must PASS.** Run it three times to make sure the watcher test is not flaky.
- [ ] **Step 5: Commit**: `feat(server): file API, assets, SSE, and watcher`

---

### Task 6: Server entry, port, runtime file, check command, and dev mode

**Files:**
- Modify: `server/index.ts`, `package.json`, `vite.config.ts`, `tsconfig.app.json` (add `scripts` to `include`), `README.md`
- Create: `server/boot.ts`, `server/boot.test.ts`, `scripts/check.ts`, `examples/.syntext/` (containing a minimal `flows/login.canvas.json` without positions, `prd-auth.md` with an embed of that file, and `design-system.md`)

**Interfaces:**
- Consumes: Task 1 (`parseCanvasText`, `normalizeCanvas`), Task 2 (`detectUnsupported`), Task 4, Task 5.
- Produces:
  - `parseArgs(argv: string[], env: NodeJS.ProcessEnv, cwd: string): { dir: string; port: number }`. Dir priority order: `--dir`, then `SYNTEXT_DIR`, then `<cwd>/.syntext`. Port from `--port`, then `PORT`, then 8787. Relative paths are resolved against `cwd`.
  - `ensureDir(dir): Promise<void>`. Creates the folder and `.gitignore` (exactly two lines) if missing. An existing `.gitignore` is not overwritten.
  - `listenFree(app, start: number, tries = 20): Promise<number>`. Tries `start`, `start+1`, and so on on `127.0.0.1`.
  - `writeRuntime(dir, port)` writes `.runtime.json`. The file is deleted on `SIGINT`/`SIGTERM`/`exit`.
  - Project name = `basename(dirname(dir))`.
  - The console prints `Syntext → http://localhost:<port>  (<dir>)`.
  - `scripts/check.ts --dir <dir>` checks:
    - every `*.canvas.json`: the `parseCanvasText` result and `normalizeCanvas` warnings,
    - every `*.md`: `detectUnsupported` and embed `doc:`/`node:` pointing to files or nodes that do not exist.
    - Results are printed per file. Exit 1 if there are errors, exit 0 if there are only warnings or everything passes.
- `package.json` scripts:
  - `"start": "tsx server/index.ts"`
  - `"check": "tsx scripts/check.ts"`
  - `"dev": "concurrently -k -n api,web \"tsx watch server/index.ts --dir examples/.syntext --port 8787\" vite"`
- `vite.config.ts` gets `server.proxy['/api'] = 'http://127.0.0.1:8787'`.

- [ ] **Step 1: Write the failing tests** for `parseArgs` (the three dir sources and relative paths), `ensureDir` (creates `.gitignore` and does not overwrite an existing one), and `listenFree` (first port taken by a dummy server → result is `start+1`).
- [ ] **Step 2: Run and confirm it fails**: `npx vitest run server/boot.test.ts`
- [ ] **Step 3: Implement.** `server/index.ts` chains `parseArgs` → `ensureDir` → store → `createApp` → `watchDir` → `express.static(dist)` + `index.html` fallback → `listenFree` → `writeRuntime`. The "dist does not exist yet" message is kept.
- [ ] **Step 4: Verify**
  - `npm test` and `npm run typecheck` must PASS.
  - `npm run check -- --dir examples/.syntext` must exit 0 and report the example canvas file with no errors.
  - `npm run build && npm start -- --dir /tmp/…/x/.syntext`: open `curl 127.0.0.1:<port>/api/info`, make sure `.runtime.json` exists, then Ctrl+C and make sure the file is gone.
- [ ] **Step 5: Commit**: `feat(server): entry, free port, runtime.json, check, and dev mode`

---

### Task 7: Browser data layer (API, file store, conflicts)

**Files:**
- Create: `src/lib/api.ts`, `src/store/useFiles.ts`, `src/lib/sync.ts`, `src/lib/sync.test.ts`
- Modify: `src/store/useDocStore.ts`, `src/lib/imageStore.ts` (rewritten on top of the API), `src/lib/insertImages.ts`, `src/lib/exporters.ts`, `src/types.ts`
- Delete: `src/lib/folders.ts` + test, `src/lib/legacy.ts` + test (no old data is read anymore), and the `idb-keyval` dependency

**Interfaces:**
- Consumes: Task 1, Task 5 (API shape).
- Produces:
  - `src/lib/api.ts`: `getInfo()`, `getTree()`, `readFile(path)`, `writeFile(path, content, baseVersion): Promise<{ ok: true; version } | { ok: false; content: string | null; version: string | null }>`, `removePath(path)`, `makeFolder(path)`, `movePath(from, to)`, `putAsset(name, blob)`, `assetUrl(name) = '/api/assets/' + encodeURIComponent(name)`, `subscribe(onEvent: (e: FileEvent) => void): () => void` (EventSource, automatic reconnect). The `FileEvent` and `TreeEntry` types come from `shared/fileApi.ts` (Task 4).
  - `src/lib/sync.ts` (pure):
    - `decideOnExternalChange(s: { dirty: boolean; baseVersion: string | null }, diskVersion: string | null): 'ignore' | 'reload' | 'reload-discard'`. The result is `ignore` when `diskVersion === baseVersion`, `reload` when there are no local edits, and `reload-discard` when there are local edits.
    - `conflictMessage(kind: 'canvas' | 'doc'): string` = `'The file was changed externally. Your last edit was not saved and has been copied to the clipboard.'`
  - `useFiles` (zustand, no persist):
    - `{ info, tree: TreeEntry[], canvases: Record<path, { nodes; edges; version } | { error }>, load(), loadCanvas(path) }`.
    - Listens to `subscribe`: every event re-calls `getTree()` and clears the affected `canvases[path]` cache. This cache is used by embeds in Docs.
  - `useDocStore`, changed:
    - Remove `persist`, `docs`, `folders`, `projects`, and every project/folder/doc action in the `createProject…importDoc` section (Explorer operations move to `useFiles` and `api`).
    - `currentId` now holds a path. New state: `name`, `baseVersion: string | null`, `savedText: string`, `status: 'loading' | 'ready' | 'invalid' | 'missing'`, `invalid?: { error, line, column }`, `warnings: string[]`.
    - `openDoc(path): Promise<void>`. Calls `readFile` → `parseCanvasText` → `normalizeCanvas` → `pruneRefs` → `followTargets`. After that `savedText = serializeCanvas(result)`, computed **after** the on-open adjustments, so opening a file writes nothing.
    - `saveCurrent(): Promise<void>`. If `status !== 'ready'`, return without writing. If `serializeCanvas(state) === savedText`, there is no write. Otherwise `writeFile`. On failure (409), the clipboard gets the local text, `toast(conflictMessage('canvas'), 'error')`, then the disk version is reloaded.
    - `applyExternal(diskVersion)` carries out the `decideOnExternalChange` decision. On reload, the selected node ids are kept and undo/redo is reset.
    - Dirty = `serializeCanvas(state) !== savedText`.
  - `imageStore.ts`:
    - `saveImage(blob, name)` keeps the resize/WebP step, then `putAsset(\`${uid('img')}.${ext}\`)` and returns `ImageMeta` with `id` = the file name.
    - `useImageUrl(id)` returns `assetUrl(id)`. `getImageBase64` and `putImageWithId` are replaced by fetch/PUT versions.
    - `gcImages` and `listImages` are removed.

- [ ] **Step 1: Write the failing tests** in `src/lib/sync.test.ts`

```ts
it('version equal to base → ignore', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'a')).toBe('ignore'))
it('no local edits → reload', () => expect(decideOnExternalChange({ dirty: false, baseVersion: 'a' }, 'b')).toBe('reload'))
it('local edits → reload-discard (disk wins)', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'b')).toBe('reload-discard'))
it('file deleted externally (null) while there are edits → reload-discard', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, null)).toBe('reload-discard'))
```

Add store tests with `api` mocked (`vi.mock('../lib/api')`):

```ts
it('openDoc on a minimal file then saveCurrent without edits → writeFile is not called', async () => {})
it('invalid status → saveCurrent never writes', async () => {})
it('409 → clipboard holds the local text, state = disk content, no second PUT', async () => {})
```

- [ ] **Step 2: Run and confirm it fails**: `npx vitest run src/lib/sync.test.ts src/store`
- [ ] **Step 3: Implement.** Components that still use `docs`/`folders`/`projects` will fail typecheck. Leave them for this task (they are fixed in Task 8). Make sure `npm test` passes.
- [ ] **Step 4: `npm test` must PASS.**
- [ ] **Step 5: Commit**: `feat: file-based browser store with conflict detection`. Typecheck may be red in this commit; note in the commit message that Task 8 fixes it.

---

### Task 8: Workspace UI, Explorer, and canvas Editor on top of files

**Files:**
- Modify: `src/App.tsx`, `src/pages/ProjectPage.tsx` (rename to `src/pages/Workspace.tsx`), `src/components/ProjectTree.tsx`, `src/pages/Editor.tsx`, `src/components/TopBar.tsx`, `src/components/EmbedPicker.tsx`, `src/components/DocEmbed.tsx`, `src/components/doc/CanvasEmbedNode.tsx`, `src/components/Mention.tsx`, `src/nodes/ImageNode.tsx`, `src/lib/embed.ts` (`canvasNodes`), `src/templates.ts` (if needed)
- Delete: `src/pages/Home.tsx`, `src/components/ProjectList.tsx`
- Test: `src/lib/canvasFile.test.ts` (layout cases), manual e2e test in the browser

**Interfaces:**
- Consumes: Task 3 (`filePathToHash`, `hashToFilePath`), Task 7 (`useFiles`, `useDocStore`, `api`).
- Produces (behavior):
  - `App`: route `#/f/<path>[?node=]`. An empty hash or a missing file opens the `.canvas.json`/`.md` file with the latest `mtime` (using `replaceState`). If there are no files at all, an empty state is shown with "New editor" and "New doc" buttons.
  - Explorer:
    - root = `.syntext/`, titled `info.project`.
    - Create a canvas file from a template: named `<Name>.canvas.json` in the selected folder, content `serializeCanvas(template)`, `baseVersion: null`.
    - Create a Doc: an empty `<Name>.md`.
    - Rename and drag-to-move use `movePath`. Afterwards a `"N other files updated"` toast is shown if `rewritten.length > 0`.
    - Delete uses `removePath` after a `confirmDialog` confirmation.
    - Conflicting names are rejected with the server's message.
  - Editor:
    - 400 ms autosave calls `saveCurrent()`.
    - Once nodes are measured (`useNodesInitialized`), if `needsLayout` is not empty, run `autoLayout` for those nodes only. Other nodes stay in place: shift the layout result to the right of the bounding box of already-positioned nodes, or to (0,0) if every node is new. Then `fitView`. This change is saved automatically by autosave.
    - `status === 'invalid'` shows a panel "Invalid file: <error> (line L, column C). Fix the file; the view updates automatically." with no canvas.
    - `warnings` are shown as a single info toast with their count, which can be opened to see the list.
  - JSON import in the TopBar writes a new `<name>.canvas.json` file to the active file's folder, with base64 images sent to `assets/`.
  - `copyElementLinks` uses `elementLink(location.origin + location.pathname, { doc: currentId, node })`.

- [ ] **Step 1: Write the failing tests** for the pure layout placement function `placeUnpositioned(nodes, edges, ids): AppNode[]` in `src/lib/layout.ts`. Cases: positioned nodes are unchanged, new nodes land to the right of the bounding box, and when every node is new they start around (0,0).
- [ ] **Step 2: Run and confirm it fails**: `npx vitest run src/lib/layout`
- [ ] **Step 3: Implement `placeUnpositioned` and all the UI changes above.** Afterwards `npm run typecheck` must be green again.
- [ ] **Step 4: Verify in the browser** (`npm run dev`, open http://localhost:5173):
  - The example `flows/login.canvas.json` is shown laid out. The file now contains `position`, and no other keys were added (`git diff examples/`).
  - Close and reopen that file. The file's `stat` mtime does not change.
  - Drag one node, wait 1 second. The file changes only in that node's `position`.
  - With the browser open, change a label from the terminal (`sed`). The canvas updates without a refresh.
  - Drag a node and immediately `sed` the file within 400 ms. The conflict toast appears, the clipboard holds the local JSON, and the file content = the `sed` version.
  - Write `{ broken` to the file. The error panel shows with a line number. Fix the file, and the canvas comes back.
  - Rename the `flows` folder → `diagrams` in the Explorer. `prd-auth.md` is updated too.
  - Paste an image. The file appears in `examples/.syntext/assets/`, and the image still shows after a reload.
  - No errors in the console.
- [ ] **Step 5: `npm test`, `npm run typecheck`, `npx oxlint`, `npm run build` all pass. Commit**: `feat: Explorer and canvas Editor on top of .syntext files`

---

### Task 9: Docs on top of Markdown files

**Files:**
- Modify: `src/pages/DocPage.tsx`, `src/types.ts` (remove `Doc.content`/`format` if no longer used)
- Test: `src/lib/docMarkdown.test.ts` (extra cases if found during verification)

**Interfaces:**
- Consumes: Task 2, Task 7 (`api`, `useFiles`, `decideOnExternalChange`, `conflictMessage`).
- Produces (DocPage behavior for the `path` prop):
  - On open: `readFile` → `markdownToHtml` as the initial Tiptap content (`emitUpdate: false`), then `unsupported = detectUnsupported(md)`. Store `baseVersion` and `dirty = false`.
  - `onUpdate` (only triggered by user edits) → `dirty = true` → 400 ms debounce → save `htmlToMarkdown(editor.getHTML())`.
  - If `unsupported.length > 0`, a permanent yellow banner is shown: "This Doc contains content the editor does not support, which will be lost when saved:" along with a list of `line N: <snippet>`. The first save is preceded by `confirmDialog({ title: 'Save and remove unsupported content?', … })`. If declined, nothing is written and the banner changes to "Changes not saved". Once confirmed, later saves for that file do not ask again.
  - SSE events and 409 use `decideOnExternalChange`. `reload` replaces the editor content (`setContent`, `emitUpdate: false`), keeping the cursor position where possible. `reload-discard` copies the local Markdown to the clipboard and shows the `conflictMessage('doc')` toast.
  - The header title = the file name, and renaming goes through `movePath`.
  - Footer: word count, embeds, broken embeds (checked against `useFiles.tree` and `useFiles.canvases`), and the "saved" / "saving…" / "not saved" status.
  - Flush autosave when the Doc is closed.

- [ ] **Step 1: Write the failing tests**: a small `htmlToMarkdown(markdownToHtml(md))` integration test for `examples/.syntext/prd-auth.md` and `design-system.md` (token table and code block). It must be stable.
- [ ] **Step 2: Run and confirm it fails or passes.** If it passes straight away, keep the test as a guard.
- [ ] **Step 3: Implement DocPage.**
- [ ] **Step 4: Verify in the browser:**
  - Open `prd-auth.md` and close it. mtime does not change.
  - Type one word. The file is saved as Markdown and embeds stay as `embed` blocks.
  - Color one word red. The result is `<span style="color:#…">` in the file.
  - Add `![x](a.png)` from the terminal. The banner shows. Type, then decline the confirmation; the file does not change. Type again, then confirm; the file is saved.
  - Change the file from the terminal while there is unsaved typing. The conflict toast appears and the clipboard holds the local Markdown.
- [ ] **Step 5: `npm test`, `npm run typecheck`, `npx oxlint`, `npm run build` pass. Commit**: `feat: Docs saved as Markdown files`

---

### Task 10: The `syntext` skill

**Files:**
- Create: `skill/syntext/SKILL.md`, `skill/syntext/reference/canvas-format.md`, `skill/syntext/reference/doc-format.md`, `skill/syntext/reference/recipes.md`, `skill/syntext/scripts/syntext.sh`
- Modify: `README.md`

**Interfaces:**
- Consumes: the formats from Tasks 1–3, the commands from Task 6.
- Produces:
  - `scripts/syntext.sh` with the `ensure` and `start <project-root>` subcommands:
    - `ensure`: check `node` (≥ 20) and `git`. If `~/.syntext/app` does not exist, run `git clone https://github.com/raisulkhairi/specloop.git ~/.syntext/app && npm ci && npm run build`. If it exists, run `git pull --ff-only`. `npm ci && npm run build` only runs when HEAD changed or `dist/` does not exist.
    - `start`: if `<root>/.syntext/.runtime.json` exists and `curl -sf 127.0.0.1:<port>/api/info` returns the same `dir`, print its URL. Otherwise run `nohup npm --prefix ~/.syntext/app start -- --dir <root>/.syntext > ~/.syntext/<hash>.log 2>&1 &`, wait until `.runtime.json` appears (max 15 seconds), then print the URL.
    - `check <root>`: `npm --prefix ~/.syntext/app run check -- --dir <root>/.syntext`.
  - `SKILL.md`:
    - Frontmatter `name: syntext` with a description that triggers the skill for flows, flowcharts, sequences, ERDs, API contracts, PRDs, specs, design systems, or "show it in Syntext".
    - Steps: `ensure` → `start` → write files → `check` → give the `#/f/<path>` URL.
    - Safety rules: re-read a file right before editing it, do not use content from an old read, and restore from `.syntext/.history/` if something was overwritten.
    - Links to the reference files.
  - `canvas-format.md`: a minimal JSON example for every type (`shape` with the `ShapeKind` list from `shared/shapeKinds.ts`, edges with label/dashed/ERD relations, `sequence` with a Mermaid `source`, `table` with `c_<name>` column ids, `api`, `tree`, `swimlane`, `frame`, `code`, `sticky`, `text`, `comment`), plus the rules for positions (may be left out) and readable ids.
  - `doc-format.md`: GFM Markdown, the supported HTML snippets (Task 2), embeds, `#/f/` links, and the list of unsupported content.
  - `recipes.md`: feature flows, PRDs, design systems, ERDs from a schema, and API contracts from routes. Content guidance is taken from `git show f7e5350:server/prompt.ts` and adapted for writing files.
  - README: how to install the skill with one command, namely `mkdir -p .claude/skills && git clone --depth 1 https://github.com/raisulkhairi/specloop.git /tmp/syntext-skill && cp -r /tmp/syntext-skill/skill/syntext .claude/skills/`.

- [ ] **Step 1: Write the failing tests**: `skill/syntext/examples.test.ts`. This test extracts every ```json``` block in `canvas-format.md` and `recipes.md`, then makes sure they all pass `parseCanvasText` and `normalizeCanvas` without warnings. Every ```markdown``` block must yield an empty `detectUnsupported`.
- [ ] **Step 2: Run and confirm it fails** (the files do not exist yet): `npx vitest run skill`
- [ ] **Step 3: Write the skill and the script.** `bash -n skill/syntext/scripts/syntext.sh` must pass.
- [ ] **Step 4: End-to-end verification** in a new test project folder (`/tmp/…/demo`):
  - Copy the skill, then run `HOME=<tmp-home> bash .claude/skills/syntext/scripts/syntext.sh ensure`. Use `SYNTEXT_REPO=<local repo path>` (an optional env in `syntext.sh`, defaulting to the GitHub URL, documented in SKILL.md) so an unpushed branch can be tested. Then run `start "$PWD"`.
  - Create `.syntext/flows/checkout.canvas.json` following a recipe, then `check`. Open the URL and make sure the diagram is shown laid out.
  - A second `start` reuses the same server (pid unchanged).
  - `git status` in the test project only shows `.syntext/` (without `.runtime.json` and `.history/`) and `.claude/`.
- [ ] **Step 5: Commit**: `feat: syntext skill (setup, run, format, recipes)`

---

### Task 11: Final cleanup

**Files:**
- Modify: `README.md`, `IMPROVEMENTS.md` (remove items that are no longer relevant), `.gitignore`

- [ ] **Step 1:** Run `grep -rn "localStorage\|idb-keyval\|projectId\|#/p/\|createProject" src server shared`. The only remaining hits are the old-link recognition in `elementLink.ts`.
- [ ] **Step 2:** `npm ci && npm test && npm run typecheck && npx oxlint && npm run build` must all pass. Also run `npm start -- --dir examples/.syntext` and open it in the browser with no errors in the console.
- [ ] **Step 3: Commit**: `chore: clean up leftover browser storage`
