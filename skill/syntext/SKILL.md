---
name: syntext
description: Tampilkan flow, flowchart, alur fitur, sequence diagram, ERD/skema database, API contract, PRD, spesifikasi, atau design system project ini secara visual di Syntext (editor kanvas + Doc di localhost). Gunakan saat developer meminta membuat/memperbarui diagram atau dokumen tersebut, meminta "tampilkan di Syntext", atau meminta Claude membaca komentar/edit yang mereka buat di Syntext.
---

# Syntext

Syntext menampilkan file di folder `.syntext/` (di root project) sebagai kanvas dan dokumen di browser. Claude menulis filenya; developer melihat dan mengedit di browser; hasil edit tersimpan kembali ke file yang sama.

- `*.canvas.json`: kanvas (flowchart, sequence, ERD, API contract, swimlane, …). Formatnya: [reference/canvas-format.md](reference/canvas-format.md)
- `*.md`: Doc (PRD, spesifikasi, design system). Formatnya: [reference/doc-format.md](reference/doc-format.md)
- Cara menyusun isi yang sering diminta: [reference/recipes.md](reference/recipes.md)

`S` di bawah adalah path skrip skill ini: `.claude/skills/syntext/scripts/syntext.sh`.

## Langkah

1. **Siapkan Syntext** (sekali per device; selanjutnya hanya mengecek update):
   `bash S ensure`
   Skrip ini membutuhkan git dan Node.js 20+, lalu meng-clone Syntext ke `~/.syntext/app`. Bila gagal, sampaikan pesan error-nya ke developer.
2. **Jalankan server** untuk project ini:
   `bash S start "$PWD"`
   Skrip mencetak URL, misalnya `http://localhost:8787`. Server yang sudah berjalan untuk project ini dipakai ulang.
3. **Tulis atau ubah file** di `.syntext/` mengikuti reference. Kelompokkan dalam folder, misalnya:
   - `flows/` untuk flowchart,
   - `api/` untuk API contract,
   - `data/` untuk ERD,
   - `docs/` untuk PRD.
4. **Periksa:**
   `bash S check "$PWD"`
   Perbaiki semua error (✗). Warning (⚠) berarti ada bagian yang diperbaiki atau dibuang otomatis; perbaiki juga bila itu bukan maksudmu.
5. **Beri developer link langsung** ke filenya: `<URL>/#/f/<path>`, misalnya `http://localhost:8787/#/f/flows/checkout.canvas.json`. Spasi di path ditulis `%20`. Minta developer memeriksa dan memberi komentar di browser.

## Aturan aman saat mengedit

- **Baca ulang file tepat sebelum mengubahnya.** Jangan pakai isi dari bacaan sebelumnya, karena developer mungkin baru saja menggeser node, menambah komentar, atau mengetik di Doc lewat browser. Ubah bagian yang perlu saja, dan pertahankan `position`, ukuran, serta komentar yang sudah ada.
- **Jangan menghapus komentar developer** (node `comment`) kecuali diminta. Baca `data.thread`-nya sebagai feedback.
- **Bila edit developer tertimpa,** versi sebelumnya ada di `.syntext/.history/<path>/` (20 versi terakhir per file). Salin kembali isi yang dibutuhkan.
- **Saat rename atau memindah file,** perbarui sendiri referensinya: `doc:` di blok embed dan link `#/f/<path>` di file lain. Rename yang dilakukan lewat Explorer di browser memperbarui referensi secara otomatis.
- **Jangan mengubah** `.syntext/.runtime.json` dan `.syntext/.gitignore`.

## Membaca feedback dari browser

Bila developer berkata "cek komentar saya di Syntext" atau "sudah saya ubah di Syntext":
- baca file kanvas terkait,
- cari node `comment` (teksnya di `data.thread[].text`; `data.target` adalah node yang dikomentari),
- lihat perubahan pada Doc,
- `git diff .syntext/` menunjukkan apa saja yang diubah sejak commit terakhir.

## Perintah lain

- `bash S stop "$PWD"`: hentikan server project ini.
- `SYNTEXT_REPO=<url atau path>`: ganti sumber clone, misalnya untuk menguji versi lokal.
