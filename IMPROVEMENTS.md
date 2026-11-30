# Rencana Improvement: Doc Editor

Dokumen ini mendata improvement untuk Doc editor rich-text (Tiptap): `src/pages/DocPage.tsx` dan `src/components/doc/`.
Diurutkan dari yang paling mendesak. Centang `[x]` jika sudah selesai.

Status per 28 Nov 2026: Doc adalah file Markdown di `.specsight/` yang diedit lewat editor rich-text (Tiptap). Konversi dua arah ada di `src/lib/docMarkdown.ts`.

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

## 2. Fitur utama

### 2.1 Gambar di Doc
- [ ] Sisipkan gambar lewat tempel (Ctrl+V), seret-lepas, atau tombol di toolbar.
- [ ] Ubah ukuran gambar dengan menarik sudutnya, atur perataan (kiri/tengah/kanan), dan beri keterangan (caption).
- **Catatan teknis:** simpan gambar di `.specsight/assets/` (`saveImage` di `src/lib/imageStore.ts`) dan tulis di Markdown sebagai `![keterangan](assets/<id>)`; `detectUnsupported` dan konversi Markdown perlu diperbarui supaya gambar tidak lagi dianggap konten tak didukung. Pakai `@tiptap/extension-image` dengan node view untuk resize.

### 2.2 Menu cepat
- [ ] **Menu `/`** (slash command) seperti Notion: ketik `/` untuk memilih judul, daftar, tabel, blok kode, garis pemisah, embed, gambar.
- [ ] **Toolbar mengambang** di atas teks yang diseleksi: tebal, miring, garis bawah, tautan, warna.
- **Catatan teknis:** pakai `@tiptap/suggestion` untuk menu `/` dan `BubbleMenu` dari `@tiptap/react/menus` untuk toolbar mengambang.

### 2.3 Ekspor Doc
- [ ] **PDF**: lewat print stylesheet (`window.print()`) dengan tema terang.
- [ ] **Word (.docx)**: konversi HTML ke docx (mis. library `docx` atau `html-docx-js`).
- [ ] Embed kanvas di hasil ekspor dirender sebagai gambar SVG/PNG (`src/lib/svgExport.ts` sudah ada).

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
- [x] Server menyimpan 20 versi terakhir setiap file di `.specsight/.history/<path>/`.
- [ ] Daftar versi dengan waktu simpan, pratinjau, dan tombol "Pulihkan versi ini" (sekarang pemulihan masih manual).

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

1. **2.1 → 2.2**: fitur yang paling terasa saat menulis
2. **2.3**: ekspor
3. **3.x**: sesuai kebutuhan
