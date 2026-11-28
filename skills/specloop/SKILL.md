---
name: specloop
description: Tampilkan flow, flowchart, alur fitur, sequence diagram, ERD/skema database, API contract, PRD, spesifikasi, atau design system project ini secara visual di Specloop (editor kanvas + Doc di localhost). Gunakan saat developer meminta membuat/memperbarui diagram atau dokumen tersebut, meminta "tampilkan di Specloop", atau meminta Claude membaca komentar/edit yang mereka buat di Specloop.
---

# Specloop

Specloop menampilkan file di folder `.specloop/` (di root project) sebagai kanvas dan dokumen di browser. Claude menulis filenya; developer melihat dan mengedit di browser; hasil edit tersimpan kembali ke file yang sama.

- `*.canvas.json`: kanvas (flowchart, sequence, ERD, API contract, swimlane, …). Formatnya: [reference/canvas-format.md](reference/canvas-format.md)
- `*.md`: Doc (PRD, spesifikasi, design system). Formatnya: [reference/doc-format.md](reference/doc-format.md)
- Cara menyusun isi yang sering diminta: [reference/recipes.md](reference/recipes.md)

`S` di bawah adalah `scripts/specloop.sh` di folder skill ini (folder tempat SKILL.md ini berada, yang disebut sebagai *base directory* saat skill dimuat). Biasanya `.claude/skills/specloop/scripts/specloop.sh` di project, atau `~/.claude/skills/specloop/scripts/specloop.sh` bila dipasang global.

## Langkah

1. **Siapkan Specloop** (sekali per device; selanjutnya hanya mengecek update):
   `bash S ensure`
   Skrip ini membutuhkan git dan Node.js 20+, lalu meng-clone Specloop ke `~/.specloop/app`. Bila gagal, sampaikan pesan error-nya ke developer.
2. **Jalankan server** untuk project ini:
   `bash S start "$PWD"`
   Skrip mencetak URL, misalnya `http://localhost:8787`. Server yang sudah berjalan untuk project ini dipakai ulang, dan port yang sama dipakai lagi setelah restart. Bila skrip memberi tahu portnya berubah, link lama tidak berlaku lagi: beri developer link baru.
3. **Tulis atau ubah file** di `.specloop/` mengikuti reference. Kelompokkan dalam folder, misalnya:
   - `flows/` untuk flowchart,
   - `api/` untuk API contract,
   - `data/` untuk ERD,
   - `docs/` untuk PRD.
4. **Periksa:**
   `bash S check "$PWD"`
   Perbaiki semua error (✗), termasuk konten Doc yang tidak didukung editor (akan hilang begitu developer mengedit Doc). Warning (⚠) berarti ada bagian yang diperbaiki atau dibuang otomatis; perbaiki juga bila itu bukan maksudmu.
   `check` juga mencatat isi file saat ini sebagai sudah kamu baca, jadi tulisanmu sendiri tidak muncul di `feedback`.
5. **Beri developer link langsung** ke filenya: `<URL>/#/f/<path>`, misalnya `http://localhost:8787/#/f/flows/checkout.canvas.json`. Spasi di path ditulis `%20`. Minta developer memeriksa dan memberi komentar di browser.

## Aturan aman saat mengedit

- **Baca ulang file tepat sebelum mengubahnya.** Jangan pakai isi dari bacaan sebelumnya, karena developer mungkin baru saja menggeser node, menambah komentar, atau mengetik di Doc lewat browser. Ubah bagian yang perlu saja, dan pertahankan `position`, ukuran, serta komentar yang sudah ada.
- **Jangan menghapus komentar developer** (node `comment`) kecuali diminta. Baca `data.thread`-nya sebagai feedback.
- **Bila edit developer tertimpa,** versi sebelumnya ada di `.specloop/.history/<path>/` (20 versi terakhir per file). Salin kembali isi yang dibutuhkan.
- **Saat rename atau memindah file,** perbarui sendiri referensinya: `doc:` di blok embed dan link `#/f/<path>` di file lain. Rename yang dilakukan lewat Explorer di browser memperbarui referensi secara otomatis.
- **Jangan mengubah** `.specloop/.runtime.json` dan `.specloop/.gitignore`.

## Membaca feedback dari browser

Bila developer berkata "cek komentar saya di Specloop" atau "sudah saya ubah di Specloop", jalankan:
`bash S feedback "$PWD"`

Hasilnya:
- **komentar terbuka** di semua kanvas: id komentar, elemen yang dikomentari, dan isi thread-nya,
- **file yang diubah developer** sejak terakhir kamu menjalankan `check` atau `feedback`, lengkap dengan diff per baris.

Lalu:
- kerjakan permintaan di komentar, dan baca ulang file sebelum mengubahnya;
- setelah sebuah komentar ditangani, tambahkan balasan ke `data.thread` (`{ "id": "m<n>", "text": "…", "at": <epoch ms> }`) dan set `"resolved": true`, supaya komentar itu hilang dari daftar terbuka;
- `git diff .specloop/` tetap berguna untuk melihat semua perubahan sejak commit terakhir.

## Perintah lain

- `bash S stop "$PWD"`: hentikan server project ini.
- `bash S feedback "$PWD"`: komentar terbuka dan perubahan dari developer (lihat di atas).
- `SPECLOOP_REPO=<url atau path>`: ganti sumber clone, misalnya untuk menguji versi lokal.
- `SPECLOOP_REF=<tag atau branch>`: pakai versi app lain. Default-nya versi yang tertulis di `scripts/specloop.sh` (`VERSION`), jadi skill dan app selalu cocok.
