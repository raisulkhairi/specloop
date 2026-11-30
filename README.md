# Specsight

Alat pribadi untuk developer yang membangun project dengan vibe coding: melihat secara visual apakah flow, PRD, API contract, ERD, dan design system yang dibuat Claude sudah sesuai. Berjalan di localhost, bukan untuk di-hosting.

Semua isi disimpan sebagai file di folder **`.specsight/`** di project Anda. Claude menulis file itu; Anda membuka Specsight di browser untuk melihat dan mengedit; hasil edit tersimpan kembali ke file yang sama (ikut git).

## Memakai di project Anda

Yang perlu disimpan di project hanya **skill `specsight`**. Pasang dari folder project:

```bash
npx specsight-skill
```

Installer menanyakan apakah skill dipasang untuk project ini (`./.claude/skills/`) atau semua project (`~/.claude/skills/`), lalu langsung menyiapkan app-nya sehingga permintaan pertama ke Claude tidak perlu menunggu build. Opsi: `-p` (project), `-g` (global), `-y` (tanpa pertanyaan), `--no-setup` (lewati penyiapan app). Untuk update, jalankan `npx specsight-skill@latest` lagi.

Cara lain:

- [skills CLI](https://github.com/vercel-labs/skills): `npx skills add raisulkhairi/specsight --skill specsight -a claude-code` (tambah `-g` untuk global).
- Manual: salin folder `skills/specsight/` dari repo ini ke `.claude/skills/`.

*Dulu bernama Specloop (dan sebelumnya Syntext).* Project lama dengan folder `.specloop/` atau `.syntext/` dipindah otomatis ke `.specsight/` saat skill pertama kali dijalankan.

**Kebutuhan:** Claude Code, git, Node.js 20+ (22.20+ untuk `npx skills`), dan shell bash. Diuji di Linux; macOS seharusnya jalan; Windows lewat WSL.

Lalu minta Claude, misalnya: *"buatkan flow checkout dan PRD-nya di Specsight"*. Skill akan:

1. meng-clone dan build Specsight sekali di `~/.specsight/app` (butuh git dan Node.js 20+),
2. menjalankan server untuk project ini (`http://localhost:8787`, atau port bebas berikutnya; port yang sama dipakai lagi setelah restart),
3. menulis file di `.specsight/`, memeriksanya, dan memberi Anda link ke file tersebut.

Isi `.specsight/`:

| Path | Isi |
| --- | --- |
| `**/*.canvas.json` | Kanvas (flowchart, sequence, ERD, API contract, …). Format: `skills/specsight/reference/canvas-format.md` |
| `**/*.md` | Doc (Markdown + embed kanvas). Format: `skills/specsight/reference/doc-format.md` |
| `assets/` | Gambar yang ditempel di kanvas |
| `.history/` | 20 versi terakhir per file, untuk memulihkan edit yang tertimpa (tidak di-commit) |
| `.runtime.json` | Port server yang sedang jalan (tidak di-commit) |

Bila Claude mengubah file yang sedang Anda buka, tampilan langsung diperbarui. Bila Anda juga punya edit yang belum tersimpan, versi di disk yang tampil, dan banner di atas file menyimpan edit Anda: **Lihat perbedaan**, **Pakai edit saya** (menimpa file; versi yang ditimpa tetap ada di `.history/`), atau **Salin edit saya**. Menutup tab dengan edit yang belum tersimpan memunculkan konfirmasi browser.

Untuk memberi feedback ke Claude, tambahkan komentar di kanvas. Panel **Komentar terbuka** di bawah Explorer mendaftar semua komentar yang belum selesai. Lalu minta Claude *"cek komentar saya di Specsight"*: skill menjalankan `feedback`, yang mencetak komentar terbuka dan diff file yang Anda ubah sejak Claude terakhir membaca.

## Mengembangkan Specsight

```bash
npm install
npm run dev        # web http://localhost:5173 + API untuk examples/.specsight
npm test           # unit test (Vitest)
npm run typecheck

# produksi untuk satu project
npm run build && npm start -- --dir /path/ke/project/.specsight
npm run check -- --dir /path/ke/project/.specsight   # periksa semua file
```

Server: `server/` (Express, hanya `127.0.0.1`). Format file: `src/lib/canvasFile.ts` dan `src/lib/docMarkdown.ts`. Skill: `skills/specsight/`.

## Fitur
- **Explorer**: pohon folder `.specsight/` di kiri (gaya VS Code). Folder di Explorer = folder di disk. Tambah folder, file **Editor** (`*.canvas.json`) dan **Doc** (`*.md`, rich text dengan toolbar format; disimpan sebagai Markdown) lewat tombol di header atau klik kanan / ⋯. Ganti nama, hapus, dan drag & drop memindahkan file di disk; embed dan link di file lain ikut diperbarui. URL `#/f/<path>`. Logika di `src/lib/pathTree.ts` dan `server/files.ts`
- **Embed elemen di Doc** (PRD, spesifikasi, README): tombol **Embed** di toolbar Doc membuka pemilih elemen dari file Editor di project yang sama (API contract, ERD, struktur folder, sequence, swimlane, frame, code block, … atau seluruh kanvas) dengan pratinjau. Di Editor, pilih elemen → ikon *Salin kode embed* → tempel di Doc. Embed disimpan sebagai blok ```` ```embed ```` (`doc:` path file kanvas + `node:`) dan **tidak menyalin isi**: pratinjau Doc selalu merender versi terbaru, jadi perubahan di Editor langsung terlihat di Doc. API contract tampil sebagai kartu HTML (teks bisa disalin), elemen lain sebagai SVG vektor (renderer yang sama dengan Export). *Buka di Editor* membuka file sumber dan menyorot elemennya; embed yang elemennya terhapus ditandai *rusak* (juga dihitung di footer Doc). Logika di `src/lib/embed.ts`
- Shape flowchart dasar: Start/End, Process, Decision, I/O. Bentuk lanjutan (Document, Database, Delay, dll.) tidak ditampilkan di UI, tapi tetap dirender untuk dokumen lama dan import Mermaid. Definisinya terpusat di `shared/shapeKinds.ts`
- Garis & panah: siku/lurus/lengkung, solid/putus-putus, kepala panah ujung/dua arah/tanpa, warna, animasi aliran. Toolbar muncul saat panah diklik. Ada juga panah bebas yang ujungnya bisa ditarik ke dua shape untuk menyambungkannya
- **Sequence diagram (UML)**: participant (participant/actor/database/queue) dengan lifeline, pesan sync/async/reply/self, activation bar otomatis, fragment `loop`/`alt`/`opt`/`par`, note (`over`/`left of`/`right of`), `box` pengelompok participant, `create`/`destroy` participant, activation otomatis atau manual (`+`/`-`, `activate`/`deactivate`), penomoran otomatis. Edit label dengan double-click, klik pesan/participant untuk mengubah arah, jenis, urutan; atau edit sebagai teks **Mermaid** (`sequenceDiagram`) dan salin sebagai Mermaid. Logika (parser, layout) di `shared/sequence.ts`
- **Import Mermaid**: tempel (Ctrl+V) teks Mermaid `flowchart`/`graph` atau `sequenceDiagram` langsung di kanvas (blok ```` ```mermaid ```` dari README juga bisa), atau lewat **Import → Mermaid**. Bentuk node (termasuk sintaks `@{ shape }` v11), label panah, garis putus-putus/tanpa kepala/dua arah, warna dari `classDef`/`style`, dan judul front matter ikut terbaca; diagram baru diletakkan dan dirapikan di kanan konten yang ada (satu langkah undo). Parser di `shared/mermaid.ts`
- **Frame / grup**: kotak berjudul di belakang isinya (tile *Frame / Grup*, atau pilih beberapa node lalu **Ctrl+G**; **Ctrl+Shift+G** melepas grup tanpa menghapus isi). Node yang di-drop ke dalam frame menjadi anggotanya dan ikut bergeser saat frame digeser; frame bisa bersarang, di-resize, diberi warna, dan disambung panah. Auto layout menjaga anggota tetap di dalam frame-nya. `subgraph` Mermaid diimpor sebagai frame
- **Mode presentasi** (tombol *Presentasi* di atas): menelusuri alur langkah demi langkah mengikuti panah — cabang "Ya" lebih dulu, loop ditampilkan sebagai "kembali ke …", dan sequence diagram per pesan. Node aktif menyala, sisanya diredupkan, kamera mengikuti. Panah yang keluar dari **response API contract** menyorot response itu di kartu (bagian kartu lain diredupkan), kamera membingkai baris response + tujuannya, cabang diurutkan dari status terkecil (2xx dulu), dan label langkah otomatis `400 Bad Request → …`. Navigasi ← → / Spasi, **P** putar otomatis, layar penuh, **Esc** keluar. Mulai dari node yang sedang dipilih bila ada. Tidak mengubah dokumen
- **Database / ERD**: node tabel (kolom, tipe, PK/FK/UQ/nullable) dan relasi dengan notasi crow's foot (1–1, 1–N, N–1, N–N, opsional). Tarik dari titik di tepi baris kolom ke kolom tabel lain untuk membuat relasi FK → PK yang menempel di barisnya. Paste SQL `CREATE TABLE` (atau Mermaid `erDiagram`) langsung di kanvas untuk impor skema — FK ke tabel yang sudah ada ikut tersambung. Salin tabel sebagai SQL, atau Export → SQL. Template *Database (ERD)*. Parser di `shared/erd.ts`
- **Swimlane** (alur lintas peran/departemen): pool berisi lajur horizontal (alur kiri → kanan) atau vertikal (atas → bawah). Drop node ke pita lajur untuk memasukkannya; pool membawa isinya saat digeser. Tambah/hapus lajur, ganti nama dengan double-click, seret garis antar lajur untuk mengubah tebalnya (lajur di bawahnya ikut bergeser), ganti orientasi, dan *Rapikan* menyusun alur dengan setiap node tetap di lajurnya. Ada template *Swimlane* (Pelanggan / Sistem / Gudang)
- **Struktur Folder**: diagram pohon folder & file dengan garis cabang (├ └ │), ikon per jenis file, dan komentar. Double-click isinya untuk menulis sebagai teks berindentasi (nama berakhiran `/` = folder, `# komentar` setelah nama; Tab/Shift+Tab mengatur indentasi, Enter mempertahankan indentasi). Paste keluaran perintah `tree` langsung ke kanvas, atau salin kembali sebagai teks `tree`. Tinggi node mengikuti jumlah baris. Parser di `src/lib/fileTree.ts`
- **API Contract**: kartu kontrak satu endpoint — method (warna per method), URL dengan parameter path `{id}` / `:id` disorot, deskripsi, headers & query params (`Key: value  # catatan`), request body, dan daftar response per status code (200/201/204/400/401/403/404/422/500, warna per kelas status) dengan body contoh ber-highlight JSON. Double-click untuk membuka form edit (validasi & rapikan JSON, tambah response sekali klik, Ctrl+Enter simpan). Salin sebagai **cURL** atau **Markdown** (siap ditempel ke Doc), atau salin body **per response** lewat tombol *Salin* yang muncul saat hover di baris status (juga di embed Doc). Setiap response punya **titik sambung sendiri** di kiri & kanan baris statusnya: tarik panah dari `201` ke langkah sukses dan dari `400` ke penanganan error; panah menempel di baris response itu (ikut bergeser saat isi kartu berubah, terhapus bila response-nya dihapus, ikut ter-export). Ikut ter-export ke SVG/PNG/PDF. Logika di `src/lib/apiContract.ts`
- **Align & distribute**: pilih ≥ 2 node (Shift+klik atau seret area) → toolbar seleksi: rata kiri/tengah/kanan/atas/tengah/bawah, jarak sama horizontal/vertikal (≥ 3 node), grup, duplikat, hapus. Shortcut gaya Figma: Alt+A/H/D, Alt+W/V/S, Alt+Shift+H/V. Frame ikut membawa isinya
- **Komentar** (seperti komentar di Figma): Komentar pada elemen tertentu tampil sebagai **pin** (badge jumlah pesan, ✓ bila selesai) di samping elemennya dengan garis penunjuk; **hover** pin untuk membaca thread, **klik** pin supaya kartu tetap terbuka. Balas di kotak balasan (**Enter** = simpan). Tandai *Selesai* (pin meredup dengan ✓); balasan baru membukanya lagi. Pesan bisa **diedit** (✏️ → pesan dimuat ke kotak input yang sama dengan balasan; Enter simpan · Esc batal, draf balasan dikembalikan; ditandai *diedit*) atau **dihapus** (🗑, Ctrl+Z untuk membatalkan; komentar ikut terhapus bila tidak ada pesan tersisa). Dibuat dari tile *Komentar*. Komentar tidak ikut export / embed. Komentar **menempel ke elemennya**: ikut bergeser saat elemen digeser / dirapikan, dan pin tidak bisa berada lebih dari 64 px dari tepi elemen (komentar lama yang terlanjur jauh didekatkan saat file dibuka). Logika di `src/lib/comments.ts`
- Code block (9 bahasa, syntax highlight, copy; lebar & tinggi bisa di-resize; baris yang lebih panjang dari lebar code block **otomatis turun ke bawah** (soft wrap, nomor baris tetap) sehingga tanpa scroll horizontal — export SVG/PNG/PDF membungkus baris dengan cara yang sama; lebar awal code block baru pas dengan kodenya (maks. 720 px). Logika di `src/lib/codeSize.ts`), teks, sticky note
- Drag & drop, sambung panah (klik panah lalu **seret titik di ujung / pangkalnya** ke elemen lain untuk memindahkan sambungan — juga ke titik response API / kolom ERD; dilepas di area kosong = batal; **double-click panah** untuk menambah / mengubah label — Enter simpan, Esc batal; klik biasa hanya memilih panah), double-click untuk edit teks, floating toolbar (warna, shape, duplikat, hapus)
- **Data selalu konsisten**: menghapus node (Delete atau tombol hapus) juga membuang id-nya dari daftar lajur swimlane, anggota frame, target komentar, dan panah yang menempel; container yang dihapus menyerahkan isinya ke container induk. Dokumen lama dibersihkan saat dibuka. Satu kali hapus = satu langkah undo. Logika di `src/lib/integrity.ts`
- Undo/redo (Ctrl+Z / Ctrl+Y), copy/paste (Ctrl+C / Ctrl+V), duplikat (Ctrl+D), auto layout (dagre), minimap
- **Gambar**: paste (Ctrl+V) screenshot/gambar, paste URL gambar, paste markup `<svg>` (mis. *Copy as SVG* dari Figma, ikon Lucide/Heroicons) atau data URL `data:image/…`. Format mengikuti clipboard: *Copy as SVG* → gambar vektor, *Copy as PNG* → PNG. Logika di `src/lib/pasteSvg.ts`. Bisa juga drag & drop file, atau tab **Uploads**. Gambar bisa di-resize (rasio terkunci), sudut membulat, ganti, download, dan disambung panah.
- Template (dipilih saat kanvas kosong), autosave ke file (`.specsight/`; gambar di `.specsight/assets/`), export PNG/JSON (gambar ikut tertanam), import JSON (menjadi file kanvas baru)
- **Export SVG & PDF vektor**: setiap node digambar ulang sebagai SVG murni (tanpa `foreignObject`/CSS/`marker`) sehingga bisa dibuka & diedit di Figma, Illustrator, Inkscape; code block tetap ber-syntax highlight. PDF satu klik dengan font Inter & JetBrains Mono tersemat (teks bisa diseleksi). Opsi *Hanya yang dipilih* berlaku untuk PNG/SVG/PDF. Renderer di `src/lib/svgExport.ts`; font OFL di `public/fonts`
- **Link elemen → rujuk di komentar**: tombol *Salin link elemen* (ikon 🔗) di toolbar elemen — atau di toolbar multi-seleksi untuk beberapa elemen sekaligus — menyalin URL `…/#/f/<path>?node=<id>`. Tempel (Ctrl+V) di balasan komentar → menjadi `@Label` (disimpan sebagai `@[Label](id)`) dan tampil sebagai chip yang bisa diklik (dicoret bila sudah dihapus). Link juga bisa dibuka langsung di browser untuk membuka file & menyorot elemennya. Link dari file lain tidak dikonversi. Logika di `src/lib/elementLink.ts` & `src/lib/mentions.ts`

## Rilis

1. Naikkan versi ke angka yang sama di tiga tempat: `package.json`, `cli/package.json`, dan `VERSION` di `skills/specsight/scripts/specsight.sh` (dijaga tes `cli/install.test.mjs`).
2. Commit, lalu `git tag vX.Y.Z && git push origin main vX.Y.Z`.
3. Terbitkan installer: `cd cli && npm publish`. Skill ikut dibundel otomatis saat `npm pack`/`publish`.

## Lisensi

MIT. Lihat [LICENSE](LICENSE).
