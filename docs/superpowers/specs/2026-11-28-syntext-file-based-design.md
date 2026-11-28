# Syntext berbasis file + skill `syntext`

Tanggal: 28 Nov 2026 · Status: draf, menunggu persetujuan

## Maksud dan alasan

Syntext dipakai developer yang membangun project dengan vibe coding. Mereka ingin melihat secara visual apakah semua yang dibuat Claude sesuai alur: flow, PRD, API contract, ERD, design system, dan sebagainya. Syntext adalah alat pribadi yang berjalan di localhost, bukan aplikasi yang di-hosting.

Alur yang diinginkan:

1. Developer hanya menyimpan **skill `syntext`** di project-nya (`.claude/skills/syntext/`).
2. Skill itu yang menyiapkan Syntext di device developer: clone repo, install, build, lalu menjalankan server untuk project tersebut.
3. Developer menyuruh Claude membuat flow, PRD, design system, dan lain-lain. Claude menulisnya sebagai file di `.syntext/` di project developer, mengikuti panduan di skill.
4. Developer membuka Syntext di browser, melihat hasilnya, dan bisa mengedit (menggeser node, menambah komentar, mengetik di Doc). Hasil edit tersimpan kembali ke file sehingga Claude bisa membacanya.

Hambatan saat ini: semua data Syntext tersimpan di browser (localStorage dan IndexedDB). Akibatnya Claude tidak bisa menulisnya, data tidak ikut git, dan data hilang bila browser dibersihkan.

## Tujuan

- Sumber data tunggal: file di `<root project>/.syntext/`. Browser tidak lagi menyimpan dokumen di localStorage atau IndexedDB.
- Sinkronisasi dua arah:
  - Perubahan file oleh Claude langsung tampil di browser tanpa refresh.
  - Edit di browser tersimpan ke file.
- Format file mudah ditulis Claude dan mudah dibaca di diff git.
- Skill `syntext` yang bisa:
  - memasang dan meng-update Syntext di device,
  - menjalankan server untuk project yang sedang dibuka,
  - mengajari Claude format file dan cara menyusun isinya.
- Semua fitur editor yang ada (kanvas, Doc, embed, komentar, presentasi, export) tetap berjalan.

## Non-goal

- Hosting, akun, multi-user, atau kolaborasi real-time antar orang.
- Integrasi AI di dalam Syntext. Terminal dan Syntext Agent sudah dihapus dan tidak dikembalikan. Claude bekerja dari luar, lewat file.
- Distribusi sebagai paket npm.
- Node type baru (misalnya swatch warna untuk design system). Design system ditulis sebagai Doc berisi tabel token dan code block.
- Konversi Mermaid otomatis di level file. Mermaid tetap tersedia lewat paste dan Import di editor.
- Migrasi data lama dari localStorage/IndexedDB. Data lama hanya percobaan, jadi Syntext mulai bersih (keputusan developer).

## Anti-goal (gagal walau secara teknis jalan)

- **Edit hilang diam-diam.** Edit developer di browser atau perubahan Claude di file hilang tanpa pemberitahuan.
- **File diubah padahal tidak diedit.** Membuka sebuah file di browser menulis ulang file itu tanpa ada edit, sehingga diff git penuh noise. Format Markdown yang ditulis Claude juga tidak boleh dirapikan ulang hanya karena file dibuka. Merapikan saat developer benar-benar mengedit diperbolehkan; lihat bagian Doc.
- **Format terlalu rumit untuk Claude.** Claude harus menebak data internal React Flow (`measured`, `internals`, posisi presisi) supaya diagramnya tampil.
- **Project developer jadi kotor.** Syntext meninggalkan `node_modules`, build output, atau file runtime yang ikut ter-commit.

## Batasan

- Butuh Node.js dan git di device developer. Repo `raisulkhairi/canva-flow` harus bisa di-clone.
- Satu server melayani satu project. Beberapa project bisa berjalan bersamaan di port yang berbeda.
- Dikerjakan di atas kode yang ada: React + Vite + zustand di browser, Express di `server/`, logika murni di `src/lib` dan `shared/` beserta test Vitest-nya.

## Pendekatan yang dipertimbangkan

1. **Server lokal sebagai pemilik file (dipilih).** Server Express membaca dan menulis `.syntext/`, memantau perubahan file, lalu memberi tahu browser lewat SSE. Browser memuat dan menyimpan file lewat API server.
   - Kelebihan: berjalan di semua browser, ada live reload, dan hanya ada satu sumber data.
   - Kekurangan: persistensi `useDocStore` harus diganti, dan perlu aturan konflik.
2. **Browser membaca folder langsung (File System Access API).** Ditolak karena:
   - hanya jalan di Chrome/Edge,
   - harus minta izin folder setiap sesi,
   - tidak ada event perubahan file, sehingga live reload dari Claude lambat dan rapuh.
3. **Tetap localStorage, disinkronkan ke file.** Ditolak karena data ada di dua tempat sekaligus, rawan bentrok, dan tidak jelas mana yang benar.

Developer memilih pendekatan 1.

## Keputusan developer

- Pendekatan 1: server lokal sebagai pemilik file.
- Edit Doc boleh merapikan ulang seluruh file `.md`. Konten yang tidak didukung harus diperingatkan dan dikonfirmasi dulu sebelum disimpan.
- Claude menulis file langsung. Pengamannya adalah panduan "baca ulang sebelum edit" di skill dan cadangan `.history/` di server.
- Data lama di browser tidak dimigrasi.
- Bisa edit di browser, dan hasilnya tersimpan ke file.
- Developer hanya menyimpan skill. Skill yang meng-clone dan menyiapkan Syntext di device.
- Usulan berikut disetujui:
  - data di `.syntext/` di project developer,
  - clone sekali per device di `~/.syntext/app`,
  - server dijalankan per project,
  - skill berisi panduan isi.
- Format Doc: **Markdown + potongan HTML**. Lihat bagian Doc di bawah.

## Desain

### 1. Struktur folder `.syntext/`

```
<root project>/.syntext/
  .gitignore              # berisi: .runtime.json dan .history/
  .runtime.json           # port & pid server yang sedang jalan (tidak di-commit)
  .history/               # cadangan versi sebelumnya per file (tidak di-commit)
  assets/                 # gambar: <imageId>.<ext>
  <folder>/…              # folder Explorer = folder di disk, bisa bersarang
    login.canvas.json     # file Editor (kanvas)
    prd-auth.md           # file Doc
```

- Folder di Explorer sama dengan folder di disk. Root Explorer sama dengan `.syntext/`, tidak termasuk `assets/` dan `.history/`.
- Jenis file ditentukan dari ekstensinya: `*.canvas.json` adalah kanvas, `*.md` adalah Doc. File lain diabaikan dan tidak ditampilkan.
- Nama yang tampil di Explorer adalah nama file tanpa ekstensi. Rename di Explorer berarti rename file di disk.
- **ID dokumen** adalah path relatif terhadap `.syntext/` dengan pemisah `/`, misalnya `flows/login.canvas.json`. ID ini dipakai di URL (`#/f/<path>`) dan di embed (`doc: flows/login.canvas.json`).
- Nama project yang tampil di UI adalah nama folder root project developer.
- Halaman Home (daftar project) dan konsep multi-project di store dihapus, karena satu server sama dengan satu project. Template tetap tersedia saat membuat file kanvas baru.

### 2. Format file kanvas (`*.canvas.json`)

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

- **Skema mengikuti `AppNode` dan `AppEdge` yang sudah ada**, tetapi dibuat longgar untuk penulis:
  - `position`, `width`, dan `height` boleh dikosongkan.
  - Field `data` yang tidak diisi diberi nilai default dengan logika yang sama seperti `makeNode` (warna, ukuran shape, tinggi tabel/API/tree/sequence dari isinya).
  - Edge tanpa `type` memakai `floating`. Gaya edge mengikuti `DEFAULT_EDGE_STYLE`.
- **Normalisasi saat dimuat** dikerjakan oleh fungsi murni di `src/lib` yang diberi test, misalnya `normalizeCanvas(raw) → { nodes, edges, warnings, needsLayout }`.
  - ID yang duplikat, edge ke node yang tidak ada, dan nilai yang tidak valid dibersihkan.
  - Setiap perbaikan dicatat sebagai warning.
- **Tata letak otomatis.** Bila ada node tanpa `position`, browser menjalankan `autoLayout` setelah node diukur. Hanya node tanpa posisi yang ditata; node yang sudah punya posisi tidak dipindah. Hasilnya lalu disimpan ke file. Ini satu-satunya penulisan otomatis tanpa edit dari developer, dan hanya terjadi sekali.
- **Saat menyimpan, file tetap ringkas** (keputusan saya, dari pertanyaan reviewer):
  - Field yang nilainya sama dengan default hasil normalisasi tidak ditulis. Jadi file minimal tulisan Claude tidak membengkak setelah developer menggeser satu node; yang bertambah hanya `position` dan field yang memang diubah.
  - Tinggi node yang mengikuti isi (table, api, tree, sequence) **selalu dihitung ulang dari isinya saat dimuat** dan tidak disimpan. Lebar dan tinggi yang di-resize manual oleh developer tetap disimpan.
  - Field sementara dibuang: `selected`, `dragging`, `measured`, `internals`, `resizing`.
  - Posisi dibulatkan ke integer.
  - JSON ditulis rapi dengan indentasi 2 spasi dan urutan key yang stabil, supaya diff git kecil.
- **ID node** sebaiknya mudah dibaca (`start`, `login_api`), karena dipakai embed (`node:`) dan link elemen. Node baru yang dibuat di browser tetap memakai `uid()`.
- Komentar, frame, swimlane, dan seluruh node type lain disimpan di file yang sama, apa adanya.
- **Gambar:** `data.imageId` merujuk ke `assets/<imageId>.<ext>`. Upload dan paste gambar di browser menulis ke `assets/` lewat API. Export JSON tetap menyematkan gambar sebagai base64. Import JSON menulis gambarnya ke `assets/`.

### 3. Format Doc (`*.md`)

- Isinya Markdown GFM: judul, daftar, checklist, tabel, kutipan, link, dan blok kode.
- Embed kanvas memakai blok yang sudah ada:

  ````
  ```embed
  doc: flows/login.canvas.json
  node: valid
  ```
  ````

- Format yang tidak ada di Markdown ditulis sebagai **potongan HTML di dalam Markdown**:
  - warna teks dan sorotan: `<span style="color:#ef4444">…</span>`, `<mark style="background:#fde68a">…</mark>`,
  - ukuran huruf: `<span style="font-size:18px">…</span>`,
  - perataan paragraf atau judul: `<p align="center">…</p>`.
  Builder memilih bentuk persisnya, asalkan bisa dibaca dua arah.
- **Konversi dua arah.** Markdown ke HTML editor memakai `marked`, melanjutkan `src/lib/docHtml.ts`. HTML editor ke Markdown memakai library pilihan builder (misalnya `turndown` dengan aturan tambahan untuk embed, taskList, tabel, dan potongan HTML di atas). Keduanya fungsi murni yang diberi test.
- **Aturan menyimpan** (keputusan developer):
  - Doc hanya ditulis ke disk setelah developer benar-benar mengedit. Membuka Doc tanpa edit tidak menulis apa pun.
  - Saat developer mengedit, seluruh file boleh diserialisasi ulang. Gaya Markdown tulisan Claude (penanda daftar, padding tabel, escaping) boleh berubah pada penyimpanan pertama.
  - Untuk Markdown tanpa format khusus, hasil md → html → md diharapkan stabil. Test round-trip menjaga kasus umum: judul, daftar, checklist, tabel, blok kode, embed, link.
  - **Konten yang tidak didukung tidak boleh hilang diam-diam.** Saat Doc dibuka, konversi mendeteksi konten yang tidak bisa direpresentasikan editor (misalnya HTML di luar potongan yang disepakati, footnote, gambar Markdown). Bila ada, Doc menampilkan peringatan yang menyebut bagian mana saja yang terdampak. Penyimpanan pertama harus dikonfirmasi developer; tanpa konfirmasi, file tidak ditulis. Fungsi deteksinya diberi test.
- Fitur toolbar Doc tetap semua. Field `format: 'html'` dan konversi Markdown lama tidak dibutuhkan lagi.

### 4. Server (`server/`)

- **Cara menjalankan:** `npm start -- --dir <path ke .syntext>`, atau env `SYNTEXT_DIR`.
  - Bila `--dir` tidak diisi, dipakai `./.syntext` dari working directory.
  - Folder dibuat bila belum ada, termasuk `.syntext/.gitignore`.
- **Port:** default 8787. Bila sudah terpakai, dipakai port bebas berikutnya. URL yang dipakai dicetak di console dan ditulis ke `.syntext/.runtime.json` (`{ port, pid, dir }`) supaya skill bisa mendeteksi server yang sudah jalan.
- **Akses lokal saja:** server hanya listen di `127.0.0.1` dan menolak host atau origin non-lokal. Pemeriksaan `isLocalRequest` yang dulu ada di `server/bridge.ts` bisa dipakai lagi.
- **Keamanan path:** semua path harus berada di dalam `--dir`. Tolak `..`, path absolut, dan symlink yang keluar dari folder.
- **API** (bentuk persisnya keputusan builder):
  - `GET /api/tree`: daftar folder dan file beserta jenis, nama, `mtime`, dan versi (hash isi).
  - `GET /api/file?path=`: isi file beserta versinya.
  - `PUT /api/file?path=` dengan `baseVersion`: tulis file. Bila versi di disk sudah berbeda, server membalas `409` beserta isi terbaru.
  - Operasi Explorer: buat folder, rename atau pindah file/folder, hapus.
  - `GET/PUT /api/assets/<file>`: gambar.
  - `GET /api/events` (SSE): event `changed`, `added`, `removed`, `renamed` per path, berasal dari watcher.
  - `GET /api/info`: `{ dir, project, version }`. Dipakai skill dan UI.
- **Watcher:** builder memilih `fs.watch` recursive atau `chokidar`.
  - Event dari tulisan server sendiri diabaikan, dengan cara mencocokkan hash.
  - Rentetan event digabung (debounce).
- **Penulisan atomik:** tulis ke file sementara, lalu `rename`, supaya Claude atau browser tidak pernah membaca file setengah jadi.
- **Cadangan versi (`.history/`)** (keputusan developer): sebelum sebuah file berubah, server menyimpan isi sebelumnya ke `.syntext/.history/<path>/<timestamp>`. Ini berlaku untuk penulisan dari browser maupun perubahan dari luar yang terdeteksi watcher. Untuk perubahan dari luar, server memakai isi terakhir yang ia ketahui di cache. Tujuannya agar edit developer yang tertimpa Claude masih bisa dipulihkan. Server menyimpan maksimal 20 versi terakhir per file (keputusan saya). Pemulihan cukup manual (developer atau Claude menyalin dari `.history/`); UI pemulihan tidak diwajibkan.
- **Produksi:** server menyajikan `dist/`. Saat pengembangan Syntext sendiri, `npm run dev` menjalankan Vite (proxy `/api` ke server) dan server dengan `--dir` ke folder contoh di dalam repo, misalnya `examples/.syntext`.

### 5. Browser

- **Store baru.** `useDocStore` tidak lagi memakai `persist` ke localStorage. Isi pohon dan dokumen datang dari API.
  - State per dokumen yang terbuka: isi, `baseVersion`, dan penanda `dirty`.
  - Undo/redo dan clipboard tetap disimpan di memori.
- **Gambar.** `imageStore` (IndexedDB) diganti dengan API assets.
- **Menyimpan.** Autosave dengan debounce (sekarang 400 ms) memanggil `PUT` dengan `baseVersion`.
- **Perubahan dari luar** (event SSE untuk file yang sedang terbuka):
  - Bila tidak ada edit yang belum tersimpan: muat ulang isi file. Selection dan viewport dipertahankan sebisanya, dan undo stack di-reset.
  - Bila ada edit yang belum tersimpan, atau `PUT` dibalas `409`: **versi di disk menang**. Browser memuat versi disk dan menampilkan toast bahwa file diubah dari luar dan edit terakhir tidak tersimpan. Sebelum dibuang, edit lokal disalin ke clipboard sebagai JSON atau Markdown supaya tidak hilang tanpa jejak. (Keputusan saya; lihat bagian Keputusan builder.)
- **Explorer** menampilkan pohon dari `/api/tree` dan ikut ter-update dari SSE. File yang ditambahkan Claude langsung muncul.
- **File tidak valid.** File yang gagal di-parse (JSON rusak) tidak ditimpa. Editor menampilkan pesan error beserta lokasinya, dan file baru bisa diedit setelah diperbaiki. Warning dari normalisasi ditampilkan sebagai toast atau panel kecil.
- **Embed dan link** (keputusan saya, dari pertanyaan reviewer):
  - Embed (`doc:`) memakai path file.
  - Link elemen menjadi **relatif**: `#/f/<path>?node=<id>`. Yang disalin ke clipboard tetap URL lengkap supaya bisa dibuka di browser, tetapi yang disimpan di komentar dan Doc adalah bentuk relatif atau token `@[Label](id)` yang sudah ada. Port dan origin bisa berubah setiap kali server dijalankan, jadi origin tidak boleh tersimpan.
  - Link lama berformat `#/p/<project>/<file>?node=` tetap dikenali saat ditempel. Origin-nya diabaikan, lalu dicocokkan ke file di project ini bila ada.
  - Saat file di-rename atau dipindah lewat Explorer, server memperbarui semua referensi ke path lama dalam operasi yang sama: `doc:` dan link elemen di semua `*.md`, serta link elemen di dalam komentar di semua `*.canvas.json`. Bila file di-rename di luar Syntext (oleh Claude atau git), referensi tidak diperbarui otomatis; embed yang rusak ditandai seperti sekarang.
- **Data lama.** Isi localStorage dan IndexedDB dari versi sebelumnya diabaikan dan tidak dimigrasi (keputusan developer).

### 6. Skill `syntext`

- **Sumber skill** ada di repo ini: `skill/syntext/SKILL.md` beserta file referensi. Developer menyalinnya ke `<project>/.claude/skills/syntext/`. README menjelaskan caranya, misalnya dengan satu perintah `curl` atau `git` yang menyalin folder skill dari GitHub.
- **Pemicu skill:** developer meminta flow, flowchart, alur, sequence, ERD, API contract, PRD, spesifikasi, design system, atau "tampilkan di Syntext".
- **Isi SKILL.md (ringkas) dan file referensi:**
  1. **Setup.**
     - Bila `~/.syntext/app` belum ada: `git clone`, lalu `npm ci` dan `npm run build`.
     - Bila sudah ada: `git pull`, lalu install dan build ulang hanya bila ada perubahan.
     - Periksa dulu bahwa Node dan git tersedia.
  2. **Jalankan.**
     - Bila `.syntext/.runtime.json` menunjuk server yang masih hidup (`/api/info` cocok dengan dir project), pakai server itu.
     - Bila tidak, jalankan `npm start -- --dir <root>/.syntext` di background dan beri tahu developer URL-nya.
  3. **Menulis isi.** Skema `*.canvas.json` per node type, dengan contoh minimal untuk shape, edge, sequence (sumber Mermaid di `data`), table/ERD, api, tree, swimlane, frame, code, sticky, comment. Ditambah format Doc dan embed.
  4. **Resep.** Flow fitur, PRD (bagian, plus embed flow dan API contract), design system (Doc dengan tabel token warna, tipografi, spacing, dan komponen), ERD dari skema, API contract dari route di kode.
  5. **Aturan aman saat mengedit** (keputusan developer): baca ulang file tepat sebelum mengedit dan jangan memakai isi dari bacaan lama, karena developer mungkin baru saja mengedit di browser. Bila edit developer tertimpa, versi sebelumnya bisa diambil dari `.syntext/.history/`.
  6. **Verifikasi.**
     - Setelah menulis, cek file valid lewat `GET /api/file`, atau dengan perintah cek dari server (misalnya `npm run check -- --dir …`) yang menjalankan `normalizeCanvas` dan melaporkan warning.
     - Lalu minta developer melihatnya di browser.
- **Panduan konten** dipindahkan dari prompt agent lama (`server/prompt.ts` di commit `f7e5350`): bentuk flowchart dasar, warna bermakna, kapan memakai sequence/swimlane/ERD/frame, dan label yang singkat. Semuanya disesuaikan untuk menulis file, bukan memanggil tool.

## Yang diserahkan ke builder

- Library watcher, konversi HTML ↔ Markdown, dan bentuk persis endpoint API.
- Bentuk persis potongan HTML untuk warna, ukuran, dan perataan di `.md`, asalkan round-trip-nya diuji.
- Cara menata kode store baru: memecah `useDocStore` atau membuat store file terpisah.
- Detail UI untuk error file, warning normalisasi, dan toast konflik.
- Perintah cek file untuk skill.

## Keputusan builder (perlu dicek developer)

- **Konflik di browser:** versi di disk menang. Edit lokal yang tertimpa disalin ke clipboard dan diberi tahu lewat toast.
- **File kanvas ringkas:** default tidak disimpan, dan tinggi node yang mengikuti isi dihitung ulang saat dimuat.
- **Link elemen relatif,** dan diperbarui saat rename lewat Explorer (di `.md` dan di komentar kanvas).
- **`.history/`:** maksimal 20 versi per file, dipulihkan secara manual.
- **Home dan multi-project:** dihapus, karena satu server sama dengan satu project.
- **Lokasi clone dan file runtime:** clone di `~/.syntext/app`, file runtime di `.syntext/.runtime.json` (di-gitignore oleh `.syntext/.gitignore`).
- **Port:** 8787, atau port bebas berikutnya.
- **Lokasi sumber skill:** `skill/syntext/` di repo ini, disalin manual ke project developer.
