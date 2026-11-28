# Syntext berbasis file + skill `syntext` — Rencana implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Data Syntext pindah dari localStorage/IndexedDB ke file di `<project>/.syntext/`. Server lokal membaca, menulis, dan memantau file itu. Browser melihat dan mengedit file lewat API. Skill `syntext` menyiapkan dan menjalankan Syntext, lalu mengajari Claude format filenya.

**Architecture:** Server Express memegang folder `.syntext/`. Ia menyediakan REST untuk pohon file, isi file (dengan versi berupa hash, dan 409 bila terjadi konflik), operasi Explorer, dan assets. Perubahan dari watcher dikirim lewat SSE. Konversi file ↔ state editor ditulis sebagai fungsi murni di `src/lib` (kanvas dan Markdown) dan `shared/` (rewrite referensi). Store browser kehilangan `persist`, project, dan folder. Satu server melayani satu project, dan URL-nya `#/f/<path>`.

**Tech Stack:** React 19, Vite 8, zustand 5, @xyflow/react 12, Tiptap 3, marked 18, turndown (baru), Express 5, Node ≥ 20 (`fs.watch` recursive), Vitest 5, tsx.

**Spec:** `docs/superpowers/specs/2026-11-28-syntext-file-based-design.md`

## Global Constraints

- Semua teks UI dan komentar kode dalam bahasa Indonesia, mengikuti gaya kode yang ada.
- Server hanya listen di `127.0.0.1`. Request dengan host atau origin non-lokal ditolak dengan 403 (`isLocalRequest` dari `git show f7e5350:server/bridge.ts`).
- Port default 8787. Bila terpakai, coba port berikutnya.
- ID dokumen adalah path relatif terhadap `.syntext/` dengan pemisah `/`, misalnya `flows/login.canvas.json`.
- Jenis file ditentukan dari ekstensi: `*.canvas.json` untuk kanvas dan `*.md` untuk Doc. File lain, `assets/`, `.history/`, dan file berawalan titik tidak tampil di pohon.
- `.syntext/.gitignore` berisi tepat dua baris: `.runtime.json` dan `.history/`.
- `.runtime.json` berisi `{ "port": number, "pid": number, "dir": string }`.
- Cadangan disimpan di `.syntext/.history/<path>/<timestamp>`, maksimal 20 per file.
- File kanvas ditulis dengan `JSON.stringify(obj, null, 2) + '\n'` dan urutan key stabil. Posisi dibulatkan ke integer.
- Membuka file tanpa edit tidak boleh menulis apa pun. Satu-satunya pengecualian adalah tata letak otomatis untuk node tanpa `position`.
- Tidak ada migrasi data localStorage/IndexedDB lama.
- Dependensi baru hanya `turndown` dan `@types/turndown`, ditambah `concurrently` sebagai devDependency untuk `npm run dev`. Library lain butuh alasan di commit.
- Setiap commit diakhiri baris `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Kerjakan di branch `feat/file-based`, jangan di `main`.
- Sebelum setiap commit, `npm run typecheck`, `npm test`, dan `npx oxlint` harus lulus. Satu-satunya pengecualian: typecheck boleh merah di commit Task 7, karena Task 8 yang memperbaiki komponen pemakainya.

## Review Focus

1. **Membuka tanpa edit.** Membuka file kanvas tulisan Claude (minimal, tanpa default) atau `.md` lalu menutupnya tidak boleh mengubah file, walaupun ada komentar yang didekatkan `followTargets` atau ref yang dipangkas `pruneRefs`. Test di Task 1 dan Task 8.
2. **Claude menulis saat ada edit yang belum tersimpan.** Versi disk menang, edit lokal masuk clipboard, dan toast muncul. Tidak boleh ada `PUT` lanjutan yang menimpa tulisan Claude. Test di Task 7 (`decideOnExternalChange`).
3. **Path berisi spasi, unicode, atau folder bersarang.** Path ini harus berfungsi di URL hash, di query API, di `doc:` embed, dan saat rename. Test di Task 3 dan Task 4.
4. **JSON rusak dari Claude.** File tidak pernah ditimpa. Editor menampilkan baris/kolom error dan pulih sendiri setelah file diperbaiki (event SSE). Test di Task 1 (lokasi error) dan Task 7 (status `invalid` tidak pernah disimpan).
5. **Rename folder yang berisi file yang dirujuk.** Semua `doc:` dan link `#/f/` ke file di dalam folder itu ikut diperbarui, termasuk link ke node. Test di Task 4.

---

### Task 1: Format file kanvas (`normalizeCanvas` / `serializeCanvas`)

**Files:**
- Create: `src/lib/canvasFile.ts`
- Test: `src/lib/canvasFile.test.ts`

**Interfaces:**
- Produces:
  - `type CanvasFile = { syntext: 1; name: string; nodes: unknown[]; edges: unknown[] }`
  - `parseCanvasText(text: string): { ok: true; raw: unknown } | { ok: false; error: string; line: number; column: number }`
  - `normalizeCanvas(raw: unknown, fallbackName: string): { name: string; nodes: AppNode[]; edges: AppEdge[]; warnings: string[]; needsLayout: string[] }`. `needsLayout` berisi id node yang tidak punya `position`.
  - `serializeCanvas(c: { name: string; nodes: AppNode[]; edges: AppEdge[] }): string`
  - `CONTENT_SIZED: ReadonlySet<AppNode['type']>` = `table`, `api`, `tree`, `sequence`

Aturan normalisasi:
- Default `data` mengikuti `makeNode` di `src/lib/nodeFactory.ts`. Pecah logika default per type menjadi fungsi `defaultData(type, partial)` yang dipakai oleh `makeNode` dan normalisasi. `makeNode` tetap lulus test lama.
- Node tanpa `position` mendapat `{x:0,y:0}` dan masuk `needsLayout`.
- Tinggi node `CONTENT_SIZED` selalu dihitung ulang (`tableSize`, `apiSize`, `treeSize`, `sequenceSize`).
- Sequence: bila `data.source` berupa string, `data` dibangun dari `parseSequence(source)`. Bila parse gagal, beri warning dan pakai `DEFAULT_SEQUENCE_SOURCE`.
- Comment: `data.text` menjadi `thread: [{ id: 'm1', text, at: Date.now() }]`.
- ID yang hilang dibuat deterministik:
  - kolom tabel: `c_<name>`,
  - lane: `<nodeId>_l<i+1>`,
  - response API: `<nodeId>_r<i+1>`,
  - edge: `e_<source>_<target>`, ditambah `_2`, `_3`, dan seterusnya bila sudah ada.
- Type yang tidak dikenal, id node duplikat, dan edge ke node yang tidak ada dibuang. Setiap pembuangan menambah satu warning berbahasa Indonesia yang menyebut id-nya.
- Edge tanpa `type` memakai `'floating'`.
- Hasil akhir dilewatkan ke `pruneRefs`.

Aturan serialisasi:
- Buang `selected`, `dragging`, `measured`, `internals`, `resizing`.
- Buang `width` dan `height` yang sama dengan ukuran default dari data node itu. Untuk `CONTENT_SIZED`, `height` selalu dibuang.
- Buang key `data` yang deep-equal dengan default type tersebut. Key identitas tetap disimpan: `shape` untuk shape dan `orientation` untuk swimlane.
- Buang edge `type: 'floating'` dan key `data` edge yang sama dengan `DEFAULT_EDGE_STYLE`.
- Urutan key node: `id, type, position, width, height, data`. Urutan key edge: `id, source, target, sourceHandle, targetHandle, type, label, data`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
const MIN = { syntext: 1, name: 'Login', nodes: [
  { id: 'start', type: 'shape', data: { shape: 'terminal', label: 'Start' } },
  { id: 'valid', type: 'shape', data: { shape: 'decision', label: 'Valid?' } },
], edges: [{ id: 'e1', source: 'start', target: 'valid' }] }

it('file minimal: default terisi, node tanpa posisi masuk needsLayout', () => {
  const c = normalizeCanvas(MIN, 'x')
  expect(c.nodes[0]).toMatchObject({ width: SHAPE_SIZE.terminal.width, data: { color: SHAPES.terminal.color } })
  expect(c.needsLayout).toEqual(['start', 'valid'])
  expect(c.edges[0].type).toBe('floating')
})
it('serialize(normalize(file minimal)) hanya menambah position', () => {
  const c = normalizeCanvas(MIN, 'x')
  const placed = c.nodes.map((n, i) => ({ ...n, position: { x: i * 10.4, y: 0 } }))
  const out = JSON.parse(serializeCanvas({ ...c, nodes: placed }))
  expect(out.nodes[1]).toEqual({ id: 'valid', type: 'shape', position: { x: 10, y: 0 }, data: { shape: 'decision', label: 'Valid?' } })
  expect(out.edges[0]).toEqual({ id: 'e1', source: 'start', target: 'valid' })
})
it('stabil: serialize ∘ normalize ∘ parse adalah identitas pada output serialize', () => {
  const once = serializeCanvas(normalizeCanvas(MIN, 'x'))
  expect(serializeCanvas(normalizeCanvas(JSON.parse(once), 'x'))).toBe(once)
})
it('tinggi tabel dihitung ulang dan tidak disimpan; lebar resize manual tetap', () => { /* tabel 3 kolom, height:999, width:400 → height = tableSize(...).height; serialize tidak punya height, punya width:400 */ })
it('tabel tanpa id kolom → c_<name>; edge sourceColumn ke c_user_id tetap valid', () => {})
it('sequence dari source Mermaid', () => { /* data:{source:'actor A\nA->>B: hi'} → participants.length 2 */ })
it('comment dari text → thread satu pesan id m1', () => {})
it('id duplikat, edge ke node hilang, type tak dikenal → dibuang + warning yang menyebut id', () => {})
it('parseCanvasText melaporkan baris & kolom JSON rusak', () => {
  expect(parseCanvasText('{\n  "a": 1,\n  oops\n}')).toMatchObject({ ok: false, line: 3 })
})
it('semua template (TEMPLATES) lolos round-trip tanpa kehilangan node/edge', () => {})
```

- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run src/lib/canvasFile.test.ts`. Harus FAIL karena modul belum ada.
- [ ] **Step 3: Implementasikan `src/lib/canvasFile.ts`** dan refaktor `defaultData` di `nodeFactory.ts`. Untuk `parseCanvasText`, hitung baris/kolom dari posisi di pesan `SyntaxError` (V8: `at position N`, dan `line N column M` pada Node 24).
- [ ] **Step 4: Jalankan `npm test`.** Semua test harus PASS, termasuk test lama `nodeFactory`/`comments`/`layout`.
- [ ] **Step 5: Commit**: `feat: format file kanvas (normalize/serialize)`

---

### Task 2: Format Doc Markdown ↔ HTML editor

**Files:**
- Create: `src/lib/docMarkdown.ts`
- Modify: `src/lib/docHtml.ts`. Pindahkan isinya ke `docMarkdown.ts`, lalu hapus `docHtml.ts` beserta test-nya. Pindahkan kasus test lamanya ke test baru.
- Test: `src/lib/docMarkdown.test.ts`
- Modify: `package.json` (tambah `turndown`, `@types/turndown`)

**Interfaces:**
- Produces:
  - `markdownToHtml(md: string): string`
  - `htmlToMarkdown(html: string): string`
  - `detectUnsupported(md: string): { kind: string; line: number; snippet: string }[]`
  - `relativizeElementLinks(href: string): string`, dari Task 3, dipakai di sini

Potongan HTML yang didukung, persis seperti yang ditulis `htmlToMarkdown` dan dibaca `markdownToHtml`:
- warna: `<span style="color:#rrggbb">…</span>`
- sorotan: `<mark style="background:#rrggbb">…</mark>`
- ukuran: `<span style="font-size:18px">…</span>`. Warna dan ukuran digabung jadi satu `style`, dengan urutan `color` lalu `font-size`.
- perataan: `<p align="center|right|justify">…</p>` dan `<h1-6 align="…">…</h1-6>`. Isi di dalam tag ini ditulis sebagai inline Markdown.

Aturan `htmlToMarkdown`:
- Gunakan turndown dengan `headingStyle: 'atx'`, `bulletListMarker: '-'`, `codeBlockStyle: 'fenced'`.
- Aturan tambahan:
  - `div[data-canvas-embed]` → `embedSnippet`,
  - `ul[data-type=taskList]` → `- [ ]` / `- [x]`,
  - tabel → GFM, dengan baris pertama sebagai header,
  - `span[style]`, `mark`, dan perataan → potongan di atas,
  - `href` link elemen absolut → relatif lewat `relativizeElementLinks`.

`detectUnsupported` memakai `marked.lexer`. Yang dilaporkan:
- token `html` yang bukan potongan di atas,
- gambar Markdown,
- footnote `[^x]`,
- definisi link referensi,
- heading setext dan baris `<br>` tidak dilaporkan.

- [ ] **Step 1: Tulis test yang gagal**

```ts
const roundTrip = (md: string) => htmlToMarkdown(markdownToHtml(md))
it.each([
  ['# Judul\n\nParagraf dengan **tebal** dan `kode`.'],
  ['- satu\n- dua\n  - anak'],
  ['1. a\n2. b'],
  ['- [ ] belum\n- [x] sudah'],
  ['| A | B |\n| --- | --- |\n| 1 | 2 |'],
  ['```ts\nconst a = 1\n```'],
  ['```embed\ndoc: flows/login.canvas.json\nnode: valid\n```'],
  ['[PRD](#/f/docs/prd%20auth.md)'],
  ['> kutipan'],
  ['<p align="center">Tengah</p>'],
  ['Teks <span style="color:#ef4444">merah</span> dan <mark style="background:#fde68a">sorot</mark>.'],
])('round-trip stabil: %s', (md) => { expect(roundTrip(md)).toBe(md) })
it('link elemen absolut ditulis relatif', () => {
  expect(htmlToMarkdown('<p><a href="http://localhost:8790/#/f/a.canvas.json?node=x">x</a></p>')).toBe('[x](#/f/a.canvas.json?node=x)')
})
it('deteksi konten tak didukung beserta barisnya', () => {
  expect(detectUnsupported('ok\n\n![img](a.png)\n\n<div class="x">y</div>\n\nteks[^1]').map((u) => [u.kind, u.line]))
    .toEqual([['gambar', 3], ['html', 5], ['footnote', 7]])
  expect(detectUnsupported('<span style="color:#ef4444">a</span>')).toEqual([])
})
```

- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run src/lib/docMarkdown.test.ts`
- [ ] **Step 3: `npm i turndown @types/turndown`**, lalu implementasikan `src/lib/docMarkdown.ts`. Sesuaikan output HTML marked dengan HTML yang dihasilkan Tiptap untuk tabel (`<table><tbody><tr><th><p>…`), supaya parse → getHTML → markdown konsisten. Tambahkan satu test yang memasukkan HTML hasil `editor.getHTML()` untuk tabel.
- [ ] **Step 4: `npm test` harus PASS.**
- [ ] **Step 5: Commit**: `feat: konversi Doc markdown ↔ HTML editor`

---

### Task 3: Referensi file (link elemen relatif, embed, rewrite saat rename)

**Files:**
- Create: `shared/refs.ts`, `shared/refs.test.ts`
- Modify: `src/lib/elementLink.ts` dan test-nya

**Interfaces:**
- Produces (`shared/refs.ts`):
  - `filePathToHash(path: string): string`. Contoh: `flows/my login.canvas.json` → `#/f/flows/my%20login.canvas.json`, dengan setiap segmen di-encode dan `/` dipertahankan.
  - `hashToFilePath(hash: string): string | null`, untuk `#/f/…` dengan atau tanpa `?node=`.
  - `rewriteRefs(text: string, from: string, to: string): string`. Mengganti path di baris `doc:` pada blok `embed` dan di link `#/f/<path>`. Bila `from` adalah folder (tanpa ekstensi file yang dikenal), semua path di bawah `from/` diganti dengan prefiks `to/`. Path lain tidak disentuh, termasuk path yang hanya berbagi prefiks, misalnya `flow` vs `flows/`.
- Produces (`src/lib/elementLink.ts`, diubah):
  - `type ElementRef = { doc: string; node: string }`. Field `project` dihapus.
  - `elementLink(base: string, ref: ElementRef): string` menghasilkan `<base>#/f/<path>?node=<id>`.
  - `findElementLinks(text)` mengenali format `#/f/<path>?node=` (dengan atau tanpa origin) dan format lama `http…#/p/<project>/<file>?node=`. Format lama menghasilkan `doc` berupa id file lama, sehingga diperlakukan sebagai link dari file lain.
  - `relativizeElementLinks(href: string): string`. Href ber-origin `http(s)://localhost|127.0.0.1:*` yang berisi `#/f/` dipotong menjadi bagian `#/f/…`. Href lain dikembalikan apa adanya.
  - `splitHash` dan `replaceElementLinks` tidak berubah.

- [ ] **Step 1: Tulis test yang gagal**

```ts
it('rewrite file: embed & link; prefiks mirip tidak tersentuh', () => {
  const md = '```embed\ndoc: flows/login.canvas.json\nnode: a\n```\n[x](#/f/flows/login.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)'
  expect(rewriteRefs(md, 'flows/login.canvas.json', 'auth/masuk.canvas.json'))
    .toBe('```embed\ndoc: auth/masuk.canvas.json\nnode: a\n```\n[x](#/f/auth/masuk.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)')
})
it('rewrite folder: semua file di bawahnya, bukan folder berprefiks sama', () => {
  expect(rewriteRefs('doc: flows/a.canvas.json\n#/f/flows/b%20c.md #/f/flowsX/a.md', 'flows', 'alur'))
    .toBe('doc: alur/a.canvas.json\n#/f/alur/b%20c.md #/f/flowsX/a.md')
})
it('path ber-spasi & unicode bolak-balik lewat hash', () => {
  const p = 'dokumen/rencana ü.md'
  expect(hashToFilePath(filePathToHash(p) + '?node=x')).toBe(p)
})
it('relativize hanya untuk origin lokal', () => {
  expect(relativizeElementLinks('http://127.0.0.1:8788/#/f/a.md')).toBe('#/f/a.md')
  expect(relativizeElementLinks('https://example.com/#/f/a.md')).toBe('https://example.com/#/f/a.md')
})
```

Tambahkan juga kasus `findElementLinks` untuk format baru dan lama di `elementLink.test.ts`.

- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run shared/refs.test.ts src/lib/elementLink.test.ts`
- [ ] **Step 3: Implementasikan.** `rewriteRefs` bekerja per kemunculan path yang sudah ter-decode. Bandingkan bentuk decode-nya, lalu tulis kembali dalam bentuk yang sama: ter-encode di link, mentah di `doc:`.
- [ ] **Step 4: `npm test` harus PASS.** Pemanggil lama `elementLink` (`src/components/Mention.tsx`) diperbaiki sementara supaya typecheck lulus. Bentuk finalnya ada di Task 8.
- [ ] **Step 5: Commit**: `feat: referensi file relatif dan rewrite saat rename`

---

### Task 4: Penyimpanan file di server

**Files:**
- Create: `server/files.ts`, `server/files.test.ts`, `shared/fileApi.ts` (tipe `TreeEntry` dan `FileEvent`, dipakai server dan browser)

**Interfaces:**
- Consumes: `rewriteRefs` (Task 3)
- Produces (`createFileStore(root: string)` mengembalikan objek berikut):
  - `resolve(rel: string): string`. Melempar `PathError` (status 400) untuk path absolut, `..`, byte NUL, segmen berawalan titik (kecuali di dalam `assets/`), atau realpath yang keluar dari root.
  - `version(content: string | Buffer): string` = sha1 hex, 12 karakter pertama.
  - `tree(): Promise<TreeEntry[]>`, dengan `TreeEntry = { path: string; kind: 'folder' | 'canvas' | 'doc'; name: string; mtime: number; version?: string }`. Diurutkan folder dulu, lalu nama dengan `localeCompare`. Nama ditulis tanpa ekstensi `.canvas.json`/`.md`.
  - `read(rel): Promise<{ content: string; version: string }>`. Melempar `NotFound` (404).
  - `write(rel, content, baseVersion: string | null): Promise<{ version: string } | { conflict: { content: string | null; version: string | null } }>`. Konflik terjadi bila versi di disk ≠ `baseVersion`. `null` berarti file harus belum ada. Penulisan memakai backup ke history, lalu `writeFile` ke `<file>.syntext-tmp-<rand>` dan `rename`. Folder induk dibuat bila belum ada.
  - `mkdir(rel)`, `remove(rel)` (file atau folder rekursif), dan `move(from, to): Promise<{ rewritten: string[] }>`. `move` menolak bila tujuan sudah ada, lalu menjalankan `rewriteRefs` pada semua `*.md` dan `*.canvas.json` lain. Penulisan rewrite juga lewat `write` (dengan backup).
  - `backup(rel, previous: string): Promise<void>`. Menulis `.history/<rel>/<YYYYMMDD-HHmmss-SSS>` lalu memangkas sampai tersisa 20 cadangan terbaru.
  - `known: Map<string, string>`, cache isi terakhir per path. Dipakai watcher (Task 5) untuk mengabaikan tulisan sendiri dan membuat backup sebelum perubahan dari luar.
  - `putAsset(name, data: Buffer)` dan `readAsset(name)`. Nama harus cocok dengan `/^[\w.-]+\.(png|jpe?g|gif|webp|svg|avif)$/i`.

- [ ] **Step 1: Tulis test yang gagal** (memakai folder temp `fs.mkdtemp`)

```ts
it('menolak path keluar root, absolut, .., dan symlink ke luar', async () => {
  for (const p of ['../x.md', '/etc/passwd', 'a/../../x.md', '.history/a', 'link-out/x.md']) await expect(() => s.resolve(p)).toThrow(PathError)
})
it('write baru (baseVersion null) → versi; ulang dengan null → konflik berisi isi disk', async () => {})
it('write dengan baseVersion basi → conflict, file tidak berubah', async () => {})
it('setiap penimpaan membuat cadangan; maksimal 20 per file', async () => {
  for (let i = 0; i < 25; i++) v = (await s.write('a.md', `v${i}`, v) as { version: string }).version
  expect(await readdir(join(root, '.history/a.md'))).toHaveLength(20)
})
it('tree: hanya .canvas.json, .md, dan folder; tanpa assets/.history/dotfile', async () => {})
it('move folder menulis ulang referensi di file lain (md & canvas) dan melaporkannya', async () => {
  // flows/login.canvas.json, prd.md (embed flows/login.canvas.json), other.canvas.json (comment text '#/f/flows/login.canvas.json?node=a')
  expect((await s.move('flows', 'alur')).rewritten.sort()).toEqual(['other.canvas.json', 'prd.md'])
  expect((await s.read('prd.md')).content).toContain('doc: alur/login.canvas.json')
})
it('move ke tujuan yang sudah ada → ditolak', async () => {})
it('path ber-spasi dan unicode bisa ditulis, dibaca, dan di-move', async () => {})
```

- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run server/files.test.ts`
- [ ] **Step 3: Implementasikan `server/files.ts`** hanya dengan `node:fs/promises`, `node:path`, dan `node:crypto`.
- [ ] **Step 4: `npm test` dan `npm run typecheck` harus PASS.**
- [ ] **Step 5: Commit**: `feat(server): penyimpanan file .syntext dengan versi, history, dan rename`

---

### Task 5: API HTTP, SSE, dan watcher

**Files:**
- Create: `server/app.ts`, `server/watch.ts`, `server/local.ts`, `server/app.test.ts`

**Interfaces:**
- Consumes: `createFileStore` (Task 4)
- Produces:
  - `isLocalRequest(req)` di `server/local.ts`, diambil dari `f7e5350:server/bridge.ts`.
  - `watchDir(store, onEvent: (e: FileEvent) => void): () => void` di `server/watch.ts`.
    - Memakai `fs.watch(root, { recursive: true })` dengan debounce 150 ms per path.
    - Event untuk path di `.history/` atau berakhiran `.syntext-tmp-*` diabaikan.
    - Event untuk path yang isinya sama dengan hash di `store.known` juga diabaikan (tulisan server sendiri).
    - Bila isi berubah, `store.backup(path, known)` dipanggil lalu cache diperbarui.
  - `type FileEvent` (di `shared/fileApi.ts`) `= { type: 'changed' | 'added' | 'removed'; path: string; version?: string } | { type: 'renamed'; from: string; to: string; rewritten: string[] }`
  - `createApp({ store, info }): { app: Express; emit: (e: FileEvent) => void }` di `server/app.ts`. Semua route `/api/*` diperiksa dengan `isLocalRequest` (403 bila gagal).

    | Route | Request | Response |
    |---|---|---|
    | `GET /api/info` | | `{ dir, project, version }` (`version` dari `package.json`) |
    | `GET /api/tree` | | `TreeEntry[]` |
    | `GET /api/file?path=` | | `{ content, version }` atau 404 |
    | `PUT /api/file?path=` | JSON `{ content, baseVersion }` | `{ version }`, atau 409 `{ content, version }` |
    | `DELETE /api/file?path=` | | 204 |
    | `POST /api/folder` | `{ path }` | 201 |
    | `POST /api/move` | `{ from, to }` | `{ rewritten }`, lalu emit `renamed` |
    | `GET /api/assets/:name` | | file, dengan `Cache-Control: max-age=31536000, immutable` |
    | `PUT /api/assets/:name` | raw body, maks 20 MB | 201 |
    | `GET /api/events` | | SSE `data: <FileEvent JSON>\n\n`, ping tiap 20 detik |

    `PathError` dibalas 400 dan `NotFound` dibalas 404, dengan body `{ error }` berbahasa Indonesia.

- [ ] **Step 1: Tulis test yang gagal.** Jalankan app di `listen(0, '127.0.0.1')` dengan folder temp, lalu pakai `fetch`.

```ts
it('PUT lalu GET; PUT basi → 409 berisi isi terbaru', async () => {})
it('host non-lokal → 403', async () => { expect((await fetch(url + '/api/tree', { headers: { host: 'evil.com' } })).status).toBe(403) })
it('path traversal → 400', async () => {})
it('perubahan dari luar memicu SSE changed + cadangan; tulisan lewat API tidak memicu SSE', async () => {
  // buka EventSource-like reader (fetch + reader), PUT a.md → tunggu 400ms tanpa event; writeFile langsung → event changed dengan versi baru; .history/a.md berisi isi lama
})
it('move memancarkan renamed dengan daftar rewritten', async () => {})
it('asset: PUT lalu GET mengembalikan byte yang sama; nama tak valid → 400', async () => {})
```

- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run server/app.test.ts`
- [ ] **Step 3: Implementasikan.** Gunakan `express.json({ limit: '10mb' })` untuk route file dan `express.raw({ type: '*/*', limit: '20mb' })` untuk assets.
- [ ] **Step 4: `npm test` harus PASS.** Jalankan tiga kali untuk memastikan test watcher tidak flaky.
- [ ] **Step 5: Commit**: `feat(server): API file, assets, SSE, dan watcher`

---

### Task 6: Entry server, port, file runtime, perintah check, dan mode dev

**Files:**
- Modify: `server/index.ts`, `package.json`, `vite.config.ts`, `tsconfig.app.json` (tambah `scripts` ke `include`), `README.md`
- Create: `server/boot.ts`, `server/boot.test.ts`, `scripts/check.ts`, `examples/.syntext/` (berisi `flows/login.canvas.json` minimal tanpa posisi, `prd-auth.md` dengan embed ke file itu, dan `design-system.md`)

**Interfaces:**
- Consumes: Task 1 (`parseCanvasText`, `normalizeCanvas`), Task 2 (`detectUnsupported`), Task 4, Task 5.
- Produces:
  - `parseArgs(argv: string[], env: NodeJS.ProcessEnv, cwd: string): { dir: string; port: number }`. Urutan prioritas dir: `--dir`, lalu `SYNTEXT_DIR`, lalu `<cwd>/.syntext`. Port dari `--port`, lalu `PORT`, lalu 8787. Path relatif di-resolve terhadap `cwd`.
  - `ensureDir(dir): Promise<void>`. Membuat folder dan `.gitignore` (tepat dua baris) bila belum ada. `.gitignore` yang sudah ada tidak ditimpa.
  - `listenFree(app, start: number, tries = 20): Promise<number>`. Mencoba `start`, `start+1`, dan seterusnya di `127.0.0.1`.
  - `writeRuntime(dir, port)` menulis `.runtime.json`. File itu dihapus saat `SIGINT`/`SIGTERM`/`exit`.
  - Nama project = `basename(dirname(dir))`.
  - Console mencetak `Syntext → http://localhost:<port>  (<dir>)`.
  - `scripts/check.ts --dir <dir>` memeriksa:
    - setiap `*.canvas.json`: hasil `parseCanvasText` dan warning `normalizeCanvas`,
    - setiap `*.md`: `detectUnsupported` dan embed `doc:`/`node:` yang menunjuk file atau node yang tidak ada.
    - Hasilnya dicetak per file. Exit 1 bila ada error, exit 0 bila hanya ada warning atau semuanya lolos.
- Script `package.json`:
  - `"start": "tsx server/index.ts"`
  - `"check": "tsx scripts/check.ts"`
  - `"dev": "concurrently -k -n api,web \"tsx watch server/index.ts --dir examples/.syntext --port 8787\" vite"`
- `vite.config.ts` mendapat `server.proxy['/api'] = 'http://127.0.0.1:8787'`.

- [ ] **Step 1: Tulis test yang gagal** untuk `parseArgs` (tiga sumber dir dan path relatif), `ensureDir` (membuat `.gitignore` dan tidak menimpa yang ada), serta `listenFree` (port pertama dipakai server dummy → hasilnya `start+1`).
- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run server/boot.test.ts`
- [ ] **Step 3: Implementasikan.** `server/index.ts` merangkai `parseArgs` → `ensureDir` → store → `createApp` → `watchDir` → `express.static(dist)` + fallback `index.html` → `listenFree` → `writeRuntime`. Pesan "dist belum ada" tetap dipertahankan.
- [ ] **Step 4: Verifikasi**
  - `npm test` dan `npm run typecheck` harus PASS.
  - `npm run check -- --dir examples/.syntext` harus exit 0 dan melaporkan file kanvas contoh tanpa error.
  - `npm run build && npm start -- --dir /tmp/…/x/.syntext`: buka `curl 127.0.0.1:<port>/api/info`, pastikan `.runtime.json` ada, lalu Ctrl+C dan pastikan file itu hilang.
- [ ] **Step 5: Commit**: `feat(server): entry, port bebas, runtime.json, check, dan mode dev`

---

### Task 7: Lapisan data browser (API, store file, konflik)

**Files:**
- Create: `src/lib/api.ts`, `src/store/useFiles.ts`, `src/lib/sync.ts`, `src/lib/sync.test.ts`
- Modify: `src/store/useDocStore.ts`, `src/lib/imageStore.ts` (ditulis ulang di atas API), `src/lib/insertImages.ts`, `src/lib/exporters.ts`, `src/types.ts`
- Delete: `src/lib/folders.ts` + test, `src/lib/legacy.ts` + test (tidak ada data lama yang dibaca lagi), dan dependensi `idb-keyval`

**Interfaces:**
- Consumes: Task 1, Task 5 (bentuk API).
- Produces:
  - `src/lib/api.ts`: `getInfo()`, `getTree()`, `readFile(path)`, `writeFile(path, content, baseVersion): Promise<{ ok: true; version } | { ok: false; content: string | null; version: string | null }>`, `removePath(path)`, `makeFolder(path)`, `movePath(from, to)`, `putAsset(name, blob)`, `assetUrl(name) = '/api/assets/' + encodeURIComponent(name)`, `subscribe(onEvent: (e: FileEvent) => void): () => void` (EventSource, reconnect otomatis). Tipe `FileEvent` dan `TreeEntry` diambil dari `shared/fileApi.ts` (Task 4).
  - `src/lib/sync.ts` (murni):
    - `decideOnExternalChange(s: { dirty: boolean; baseVersion: string | null }, diskVersion: string | null): 'ignore' | 'reload' | 'reload-discard'`. Hasilnya `ignore` bila `diskVersion === baseVersion`, `reload` bila tidak ada edit lokal, dan `reload-discard` bila ada edit lokal.
    - `conflictMessage(kind: 'canvas' | 'doc'): string` = `'File diubah dari luar. Edit terakhir Anda tidak tersimpan dan sudah disalin ke clipboard.'`
  - `useFiles` (zustand, tanpa persist):
    - `{ info, tree: TreeEntry[], canvases: Record<path, { nodes; edges; version } | { error }>, load(), loadCanvas(path) }`.
    - Mendengarkan `subscribe`: setiap event memanggil `getTree()` ulang dan menghapus cache `canvases[path]` yang terdampak. Cache ini dipakai embed di Doc.
  - `useDocStore`, diubah:
    - Hapus `persist`, `docs`, `folders`, `projects`, dan semua aksi project/folder/doc di bagian `createProject…importDoc` (operasi Explorer pindah ke `useFiles` dan `api`).
    - `currentId` sekarang berisi path. State baru: `name`, `baseVersion: string | null`, `savedText: string`, `status: 'loading' | 'ready' | 'invalid' | 'missing'`, `invalid?: { error, line, column }`, `warnings: string[]`.
    - `openDoc(path): Promise<void>`. Memanggil `readFile` → `parseCanvasText` → `normalizeCanvas` → `pruneRefs` → `followTargets`. Setelah itu `savedText = serializeCanvas(hasil)`, dihitung **setelah** penyesuaian saat dibuka, supaya membuka file tidak menulis apa pun.
    - `saveCurrent(): Promise<void>`. Bila `status !== 'ready'`, keluar tanpa menulis. Bila `serializeCanvas(state) === savedText`, tidak ada penulisan. Selain itu `writeFile`. Bila gagal (409), clipboard diisi teks lokal, `toast(conflictMessage('canvas'), 'error')`, lalu versi disk dimuat ulang.
    - `applyExternal(diskVersion)` menjalankan keputusan `decideOnExternalChange`. Saat reload, id node yang terpilih dipertahankan dan undo/redo di-reset.
    - Dirty = `serializeCanvas(state) !== savedText`.
  - `imageStore.ts`:
    - `saveImage(blob, name)` mempertahankan resize/WebP, lalu `putAsset(\`${uid('img')}.${ext}\`)` dan mengembalikan `ImageMeta` dengan `id` = nama file.
    - `useImageUrl(id)` menghasilkan `assetUrl(id)`. `getImageBase64` dan `putImageWithId` diganti versi fetch/PUT.
    - `gcImages` dan `listImages` dihapus.

- [ ] **Step 1: Tulis test yang gagal** di `src/lib/sync.test.ts`

```ts
it('versi sama dengan base → ignore', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'a')).toBe('ignore'))
it('tanpa edit lokal → reload', () => expect(decideOnExternalChange({ dirty: false, baseVersion: 'a' }, 'b')).toBe('reload'))
it('ada edit lokal → reload-discard (disk menang)', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, 'b')).toBe('reload-discard'))
it('file dihapus dari luar (null) saat ada edit → reload-discard', () => expect(decideOnExternalChange({ dirty: true, baseVersion: 'a' }, null)).toBe('reload-discard'))
```

Tambahkan test store dengan `api` di-mock (`vi.mock('../lib/api')`):

```ts
it('openDoc file minimal lalu saveCurrent tanpa edit → writeFile tidak dipanggil', async () => {})
it('status invalid → saveCurrent tidak pernah menulis', async () => {})
it('409 → clipboard berisi teks lokal, state = isi disk, tidak ada PUT kedua', async () => {})
```

- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run src/lib/sync.test.ts src/store`
- [ ] **Step 3: Implementasikan.** Komponen yang masih memakai `docs`/`folders`/`projects` akan gagal typecheck. Untuk task ini, biarkan saja (dibereskan di Task 8). Pastikan `npm test` lulus.
- [ ] **Step 4: `npm test` harus PASS.**
- [ ] **Step 5: Commit**: `feat: store browser berbasis file dengan deteksi konflik`. Typecheck boleh merah di commit ini; catat di pesan commit bahwa Task 8 menyelesaikannya.

---

### Task 8: UI ruang kerja, Explorer, dan Editor kanvas di atas file

**Files:**
- Modify: `src/App.tsx`, `src/pages/ProjectPage.tsx` (rename ke `src/pages/Workspace.tsx`), `src/components/ProjectTree.tsx`, `src/pages/Editor.tsx`, `src/components/TopBar.tsx`, `src/components/EmbedPicker.tsx`, `src/components/DocEmbed.tsx`, `src/components/doc/CanvasEmbedNode.tsx`, `src/components/Mention.tsx`, `src/nodes/ImageNode.tsx`, `src/lib/embed.ts` (`canvasNodes`), `src/templates.ts` (bila perlu)
- Delete: `src/pages/Home.tsx`, `src/components/ProjectList.tsx`
- Test: `src/lib/canvasFile.test.ts` (kasus layout), test e2e manual di browser

**Interfaces:**
- Consumes: Task 3 (`filePathToHash`, `hashToFilePath`), Task 7 (`useFiles`, `useDocStore`, `api`).
- Produces (perilaku):
  - `App`: route `#/f/<path>[?node=]`. Hash kosong atau file yang tidak ada membuka file `.canvas.json`/`.md` dengan `mtime` terbaru (pakai `replaceState`). Bila tidak ada file sama sekali, tampil keadaan kosong berisi tombol "Editor baru" dan "Doc baru".
  - Explorer:
    - root = `.syntext/`, dengan judul `info.project`.
    - Buat file kanvas dari template: nama `<Nama>.canvas.json` di folder terpilih, isi `serializeCanvas(template)`, `baseVersion: null`.
    - Buat Doc: `<Nama>.md` kosong.
    - Rename dan drag-pindah memakai `movePath`. Setelah itu tampil toast `"N file lain diperbarui"` bila `rewritten.length > 0`.
    - Hapus memakai `removePath` setelah konfirmasi `confirmDialog`.
    - Nama yang bentrok ditolak dengan pesan dari server.
  - Editor:
    - Autosave 400 ms memanggil `saveCurrent()`.
    - Setelah node diukur (`useNodesInitialized`), bila `needsLayout` tidak kosong, jalankan `autoLayout` hanya untuk node tersebut. Node lain tetap di posisinya: geser hasil layout ke kanan bounding box node yang sudah berposisi, atau ke (0,0) bila semua node baru. Lalu `fitView`. Perubahan ini otomatis tersimpan lewat autosave.
    - `status === 'invalid'` menampilkan panel "File tidak valid: <error> (baris L, kolom C). Perbaiki filenya; tampilan diperbarui otomatis." tanpa kanvas.
    - `warnings` tampil sebagai satu toast info berisi jumlahnya, dan bisa dibuka untuk melihat daftarnya.
  - Import JSON di TopBar menulis file baru `<name>.canvas.json` ke folder file aktif, dengan gambar base64 dikirim ke `assets/`.
  - `copyElementLinks` memakai `elementLink(location.origin + location.pathname, { doc: currentId, node })`.

- [ ] **Step 1: Tulis test yang gagal** untuk fungsi murni penempatan layout `placeUnpositioned(nodes, edges, ids): AppNode[]` di `src/lib/layout.ts`. Kasusnya: node berposisi tidak berubah, node baru berada di kanan bounding box, dan semua node baru berawal di sekitar (0,0).
- [ ] **Step 2: Jalankan dan pastikan gagal**: `npx vitest run src/lib/layout`
- [ ] **Step 3: Implementasikan `placeUnpositioned` dan semua perubahan UI di atas.** Setelahnya `npm run typecheck` harus kembali hijau.
- [ ] **Step 4: Verifikasi di browser** (`npm run dev`, buka http://localhost:5173):
  - `flows/login.canvas.json` contoh tampil tertata. Isi file sekarang memuat `position`, dan tidak ada key lain yang bertambah (`git diff examples/`).
  - Tutup lalu buka ulang file itu. `stat` mtime file tidak berubah.
  - Geser satu node, tunggu 1 detik. File berubah hanya pada `position` node itu.
  - Saat browser terbuka, ubah label dari terminal (`sed`). Kanvas ter-update tanpa refresh.
  - Geser node lalu segera `sed` file dalam waktu kurang dari 400 ms. Toast konflik muncul, clipboard berisi JSON lokal, dan isi file = versi `sed`.
  - Tulis `{ rusak` ke file. Panel error tampil dengan nomor baris. Perbaiki file, kanvas kembali tampil.
  - Rename folder `flows` → `alur` di Explorer. `prd-auth.md` ikut diperbarui.
  - Paste gambar. File muncul di `examples/.syntext/assets/`, dan gambar tetap tampil setelah reload.
  - Tidak ada error di console.
- [ ] **Step 5: `npm test`, `npm run typecheck`, `npx oxlint`, `npm run build` semua lulus. Commit**: `feat: Explorer dan Editor kanvas di atas file .syntext`

---

### Task 9: Doc di atas file Markdown

**Files:**
- Modify: `src/pages/DocPage.tsx`, `src/types.ts` (hapus `Doc.content`/`format` bila sudah tidak terpakai)
- Test: `src/lib/docMarkdown.test.ts` (kasus tambahan bila ditemukan saat verifikasi)

**Interfaces:**
- Consumes: Task 2, Task 7 (`api`, `useFiles`, `decideOnExternalChange`, `conflictMessage`).
- Produces (perilaku DocPage untuk prop `path`):
  - Saat dibuka: `readFile` → `markdownToHtml` sebagai konten awal Tiptap (`emitUpdate: false`), lalu `unsupported = detectUnsupported(md)`. Simpan `baseVersion` dan `dirty = false`.
  - `onUpdate` (hanya terpicu oleh edit pengguna) → `dirty = true` → debounce 400 ms → simpan `htmlToMarkdown(editor.getHTML())`.
  - Bila `unsupported.length > 0`, tampil banner kuning permanen: "Doc ini berisi konten yang tidak didukung editor dan akan hilang bila disimpan:" beserta daftar `baris N: <snippet>`. Penyimpanan pertama didahului `confirmDialog({ title: 'Simpan dan hapus konten tak didukung?', … })`. Bila ditolak, tidak ada penulisan dan banner berubah menjadi "Perubahan tidak disimpan". Setelah dikonfirmasi sekali, penyimpanan berikutnya untuk file itu tidak bertanya lagi.
  - Event SSE dan 409 memakai `decideOnExternalChange`. `reload` mengganti konten editor (`setContent`, `emitUpdate: false`) dengan posisi kursor dipertahankan sebisanya. `reload-discard` menyalin Markdown lokal ke clipboard dan menampilkan toast `conflictMessage('doc')`.
  - Judul di header = nama file, dan rename lewat `movePath`.
  - Footer: jumlah kata, embed, embed rusak (dicek terhadap `useFiles.tree` dan `useFiles.canvases`), dan status "tersimpan" / "menyimpan…" / "tidak tersimpan".
  - Flush autosave saat Doc ditutup.

- [ ] **Step 1: Tulis test yang gagal**: test integrasi kecil `htmlToMarkdown(markdownToHtml(md))` untuk `examples/.syntext/prd-auth.md` dan `design-system.md` (tabel token dan code block). Harus stabil.
- [ ] **Step 2: Jalankan dan pastikan gagal atau lulus.** Bila langsung lulus, tetap pertahankan test itu sebagai penjaga.
- [ ] **Step 3: Implementasikan DocPage.**
- [ ] **Step 4: Verifikasi di browser:**
  - Buka `prd-auth.md` lalu tutup. mtime tidak berubah.
  - Ketik satu kata. File tersimpan sebagai Markdown dan embed tetap berbentuk blok `embed`.
  - Beri warna merah satu kata. Hasilnya `<span style="color:#…">` di file.
  - Tambahkan `![x](a.png)` dari terminal. Banner tampil. Ketik lalu tolak konfirmasi, file tidak berubah. Ketik lagi lalu konfirmasi, file tersimpan.
  - Ubah file dari terminal saat ada ketikan yang belum tersimpan. Toast konflik muncul dan clipboard berisi Markdown lokal.
- [ ] **Step 5: `npm test`, `npm run typecheck`, `npx oxlint`, `npm run build` lulus. Commit**: `feat: Doc tersimpan sebagai file Markdown`

---

### Task 10: Skill `syntext`

**Files:**
- Create: `skill/syntext/SKILL.md`, `skill/syntext/reference/canvas-format.md`, `skill/syntext/reference/doc-format.md`, `skill/syntext/reference/recipes.md`, `skill/syntext/scripts/syntext.sh`
- Modify: `README.md`

**Interfaces:**
- Consumes: format dari Task 1–3, perintah dari Task 6.
- Produces:
  - `scripts/syntext.sh` dengan subperintah `ensure` dan `start <project-root>`:
    - `ensure`: periksa `node` (≥ 20) dan `git`. Bila `~/.syntext/app` belum ada, jalankan `git clone https://github.com/raisulkhairi/canva-flow.git ~/.syntext/app && npm ci && npm run build`. Bila sudah ada, jalankan `git pull --ff-only`. `npm ci && npm run build` hanya dijalankan bila HEAD berubah atau `dist/` belum ada.
    - `start`: bila `<root>/.syntext/.runtime.json` ada dan `curl -sf 127.0.0.1:<port>/api/info` mengembalikan `dir` yang sama, cetak URL-nya. Bila tidak, jalankan `nohup npm --prefix ~/.syntext/app start -- --dir <root>/.syntext > ~/.syntext/<hash>.log 2>&1 &`, tunggu sampai `.runtime.json` muncul (maks 15 detik), lalu cetak URL.
    - `check <root>`: `npm --prefix ~/.syntext/app run check -- --dir <root>/.syntext`.
  - `SKILL.md`:
    - Frontmatter `name: syntext` dengan description yang memicu skill untuk flow, flowchart, alur, sequence, ERD, API contract, PRD, spesifikasi, design system, atau "tampilkan di Syntext".
    - Langkah: `ensure` → `start` → tulis file → `check` → beri URL `#/f/<path>`.
    - Aturan aman: baca ulang file tepat sebelum mengedit, jangan memakai isi dari bacaan lama, dan pulihkan dari `.syntext/.history/` bila ada yang tertimpa.
    - Tautan ke file reference.
  - `canvas-format.md`: contoh JSON minimal untuk setiap type (`shape` dengan daftar `ShapeKind` dari `shared/shapeKinds.ts`, edge beserta label/dashed/relasi ERD, `sequence` dengan `source` Mermaid, `table` dengan id kolom `c_<name>`, `api`, `tree`, `swimlane`, `frame`, `code`, `sticky`, `text`, `comment`), serta aturan posisi (boleh dikosongkan) dan id yang mudah dibaca.
  - `doc-format.md`: Markdown GFM, potongan HTML yang didukung (Task 2), embed, link `#/f/`, dan daftar konten yang tidak didukung.
  - `recipes.md`: flow fitur, PRD, design system, ERD dari skema, dan API contract dari route. Panduan konten diambil dari `git show f7e5350:server/prompt.ts` dan disesuaikan untuk menulis file.
  - README: cara memasang skill dengan satu perintah, yaitu `mkdir -p .claude/skills && git clone --depth 1 https://github.com/raisulkhairi/canva-flow.git /tmp/syntext-skill && cp -r /tmp/syntext-skill/skill/syntext .claude/skills/`.

- [ ] **Step 1: Tulis test yang gagal**: `skill/syntext/examples.test.ts`. Test ini mengekstrak setiap blok ```json``` di `canvas-format.md` dan `recipes.md`, lalu memastikan semuanya lolos `parseCanvasText` dan `normalizeCanvas` tanpa warning. Setiap blok ```markdown``` harus menghasilkan `detectUnsupported` kosong.
- [ ] **Step 2: Jalankan dan pastikan gagal** (file belum ada): `npx vitest run skill`
- [ ] **Step 3: Tulis skill dan skrip.** `bash -n skill/syntext/scripts/syntext.sh` harus lulus.
- [ ] **Step 4: Verifikasi end-to-end** di folder project uji baru (`/tmp/…/demo`):
  - Salin skill, lalu jalankan `HOME=<tmp-home> bash .claude/skills/syntext/scripts/syntext.sh ensure`. Gunakan `SYNTEXT_REPO=<path repo lokal>` (env opsional di `syntext.sh`, default URL GitHub, didokumentasikan di SKILL.md) supaya branch yang belum di-push bisa diuji. Lalu jalankan `start "$PWD"`.
  - Buat `.syntext/flows/checkout.canvas.json` mengikuti resep, lalu `check`. Buka URL dan pastikan diagram tampil tertata.
  - `start` kedua memakai server yang sama (pid tidak berubah).
  - `git status` di project uji hanya menampilkan `.syntext/` (tanpa `.runtime.json` dan `.history/`) dan `.claude/`.
- [ ] **Step 5: Commit**: `feat: skill syntext (setup, jalankan, format, resep)`

---

### Task 11: Pembersihan akhir

**Files:**
- Modify: `README.md`, `IMPROVEMENTS.md` (hapus item yang sudah tidak relevan), `.gitignore`

- [ ] **Step 1:** Jalankan `grep -rn "localStorage\|idb-keyval\|projectId\|#/p/\|createProject" src server shared`. Hasil yang tersisa hanya pengenalan link lama di `elementLink.ts`.
- [ ] **Step 2:** `npm ci && npm test && npm run typecheck && npx oxlint && npm run build` harus lulus semua. Jalankan juga `npm start -- --dir examples/.syntext` dan buka di browser tanpa error di console.
- [ ] **Step 3: Commit**: `chore: bersihkan sisa penyimpanan browser`
