# Rencana Improvement: Doc Editor

Dokumen ini mendata improvement untuk Doc editor rich-text (Tiptap): `src/pages/DocPage.tsx` dan `src/components/doc/`.
Diurutkan dari yang paling mendesak. Centang `[x]` jika sudah selesai.

Status per 9 Nov 2026: Doc sudah berupa editor rich-text dengan toolbar (tebal, ukuran huruf, warna, rata, daftar, tabel, embed kanvas). Doc lama berformat Markdown dikonversi otomatis ke HTML saat dibuka.

---

## 0. Persiapan

- [ ] **Inisialisasi git dan commit kondisi sekarang**
  - Alasan: proyek belum berupa repo git, jadi perubahan sulit dikembalikan.
  - Langkah: `git init`, tambahkan `.gitignore` (`node_modules`, `dist`), lalu commit awal.

---

## 1. Perbaikan

### 1.1 Kontrol tabel
- [x] Menu kontekstual saat kursor berada di dalam tabel (`src/components/doc/TableMenu.tsx`):
  - tambah baris di atas / di bawah
  - tambah kolom di kiri / di kanan
  - hapus baris / kolom / seluruh tabel
  - gabung dan pisah sel
  - nyalakan / matikan baris judul (header)
- **Masalah sekarang:** tabel hanya bisa disisipkan. Baris baru hanya bisa ditambah dengan Tab di sel terakhir, dan kolom tidak bisa ditambah sama sekali.
- **Catatan teknis:** perintahnya sudah ada di `TableKit` (`addRowAfter`, `addColumnBefore`, `deleteTable`, `mergeCells`, `toggleHeaderRow`, …). Yang perlu dibuat hanya UI-nya. Bisa memakai `@tiptap/extension-bubble-menu` (sudah terpasang) dengan `shouldShow` = `editor.isActive('table')`.

### 1.2 Tempel dari Google Docs / Word
- [x] Buang warna teks hitam/putih dan latar bawaan saat menempel HTML dari luar (`src/lib/pasteClean.ts`).
- [x] Pintasan **Ctrl+Shift+V** untuk "Tempel tanpa format" (sudah bawaan ProseMirror: Shift saat paste = teks polos).
- **Masalah sekarang:** ekstensi `Color` ikut membaca `style="color: #000"` dari sumber, sehingga teks hampir tidak terlihat di tema gelap.
- **Catatan teknis:** gunakan `editorProps.transformPastedHTML` untuk membersihkan `color`, `background`, `font-family` bawaan, dan `font-size` dalam `pt`. Pertahankan warna yang memang dipilih pengguna.

### 1.3 Pindahkan isi Doc ke IndexedDB
- [ ] Simpan `content` Doc di IndexedDB. localStorage cukup menyimpan metadata (nama, folder, tanggal).
- [ ] Migrasi data lama dari localStorage (naikkan `version` persist store).
- **Masalah sekarang:** semua data ada di localStorage (`syntext`) yang batasnya sekitar 5MB. HTML lebih boros dari Markdown, jadi batas ini lebih cepat tercapai, dan tidak ada peringatan saat penuh.
- **Catatan teknis:** pola IndexedDB sudah dipakai di `src/lib/imageStore.ts` dan `src/lib/chatStore.ts`. Poin ini adalah syarat untuk 2.1 (gambar).

---

## 2. Fitur utama

### 2.1 Gambar di Doc
- [ ] Sisipkan gambar lewat tempel (Ctrl+V), seret-lepas, atau tombol di toolbar.
- [ ] Ubah ukuran gambar dengan menarik sudutnya, atur perataan (kiri/tengah/kanan), dan beri keterangan (caption).
- **Catatan teknis:** simpan gambar di `imageStore` dan simpan hanya ID-nya di HTML, supaya tidak menjadi base64 yang besar. Pakai `@tiptap/extension-image` dengan node view untuk resize.

### 2.2 Menu cepat
- [ ] **Menu `/`** (slash command) seperti Notion: ketik `/` untuk memilih judul, daftar, tabel, blok kode, garis pemisah, embed, gambar.
- [ ] **Toolbar mengambang** di atas teks yang diseleksi: tebal, miring, garis bawah, tautan, warna.
- **Catatan teknis:** pakai `@tiptap/suggestion` untuk menu `/` dan `BubbleMenu` dari `@tiptap/react/menus` untuk toolbar mengambang.

### 2.3 Ekspor Doc
- [ ] **PDF**: lewat print stylesheet (`window.print()`) dengan tema terang.
- [ ] **Word (.docx)**: konversi HTML ke docx (mis. library `docx` atau `html-docx-js`).
- [ ] **Markdown (.md)**: konversi HTML ke Markdown (mis. `turndown`). Embed kanvas ditulis kembali sebagai blok ```` ```embed ````.
- [ ] Embed kanvas di hasil ekspor dirender sebagai gambar SVG/PNG (`src/lib/svgExport.ts` sudah ada).

### 2.4 AI agent bisa membaca & menulis Doc
- [ ] Tambah tool agent: `read_doc`, `write_doc` / `append_doc`, dan `list_docs`.
- [ ] Contoh penggunaan: "buatkan PRD dari diagram ini", "rangkum dokumen ini", "tambahkan bagian API dari kanvas".
- **Catatan teknis:** saat ini agent (`src/agent/canvasTools.ts`) hanya punya tool kanvas. Kirim isi Doc ke agent dalam bentuk Markdown (lihat 2.3) supaya hemat token, lalu konversi balik ke HTML dengan `markdownToHtml` (`src/lib/docHtml.ts`).

---

## 3. Pelengkap

### 3.1 Daftar isi otomatis
- [ ] Panel samping berisi daftar Judul 1–3. Klik judul untuk melompat ke bagiannya, dan bagian yang sedang dibaca ditandai.
- **Catatan teknis:** pakai `@tiptap/extension-table-of-contents` atau baca node `heading` dari `editor.state.doc`.

### 3.2 Cari & ganti
- [ ] **Ctrl+F**: cari teks, sorot semua hasilnya, lompat ke hasil sebelumnya/berikutnya.
- [ ] **Ctrl+H**: ganti satu atau semua hasil.
- **Catatan teknis:** plugin ProseMirror dengan decoration untuk menyorot hasil.

### 3.3 Riwayat versi
- [ ] Simpan snapshot otomatis (mis. tiap 10 menit saat ada perubahan, dan saat Doc ditutup).
- [ ] Daftar versi dengan waktu simpan, pratinjau, dan tombol "Pulihkan versi ini".
- **Catatan teknis:** simpan di IndexedDB (lihat 1.3) dengan batas jumlah versi per Doc.

### 3.4 Mode kertas putih
- [ ] Pilihan tampilan Doc: gelap (sekarang) atau kertas putih seperti dokumen cetak.
- [ ] Mode putih juga dipakai sebagai gaya cetak/PDF (lihat 2.3).

### 3.5 Lain-lain (opsional)
- [ ] Jarak baris dan spasi paragraf (`LineHeight` dari `TextStyleKit`, sekarang dimatikan).
- [ ] Indentasi paragraf (Tab / Shift+Tab di luar daftar).
- [ ] Superscript / subscript.
- [ ] Pintasan **Ctrl+K** untuk tautan (sekarang hanya lewat tombol toolbar).
- [ ] Hitungan karakter dan perkiraan waktu baca di footer.
- [ ] Komentar pada teks yang diseleksi.

---

## Urutan pengerjaan yang disarankan

1. **0**: git init dan commit
2. **1.1 → 1.2 → 1.3**: perbaiki masalah yang sudah ada
3. **2.1 → 2.2**: fitur yang paling terasa saat menulis
4. **2.3 → 2.4**: ekspor dan integrasi AI
5. **3.x**: sesuai kebutuhan
