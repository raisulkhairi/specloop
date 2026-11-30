# Resep

Panduan menyusun isi yang sering diminta. Semua file ditulis di `.specsight/` di root project.

## Prinsip diagram yang baik

- **Bentuk dasar** flowchart: `terminal` untuk Start/End, `process` untuk langkah, `decision` untuk pertanyaan ya/tidak, `io` untuk input/output pengguna.
- **Decision** punya tepat dua edge keluar dengan label (`Ya`/`Tidak`).
- **Label** singkat dan konkret. Usahakan 5–15 node per kanvas; proses besar dipecah ke beberapa kanvas, lalu ditautkan dengan link `#/f/...` di Doc.
- **Warna bermakna**, dan pakai konsisten:
  - jalur berhasil hijau `#10b981`,
  - error merah `#ef4444`,
  - sistem eksternal cyan `#06b6d4`.
- **Garis putus-putus** (`"dashed": true`) untuk alur opsional, async, atau proses latar.
- **Pilih jenis diagram sesuai isinya:**
  - sequence untuk "siapa memanggil siapa" dari waktu ke waktu (request/response API, OAuth, callback pembayaran, antrean),
  - swimlane untuk proses yang melibatkan beberapa peran (pelanggan/sistem/admin),
  - frame untuk mengelompokkan lapisan arsitektur.
- **Saat mengubah diagram yang sudah ada:** baca file terbaru, pakai ulang id node yang ada, dan pertahankan `position` serta `width`/`height` yang sudah ditulis developer.

## Flow fitur

1. Baca kode fitur (route, handler, komponen) supaya alurnya sesuai implementasi, bukan tebakan.
2. Tulis `flows/<fitur>.canvas.json` tanpa posisi. Contohnya:

```json
{
  "specsight": 1,
  "name": "Checkout",
  "nodes": [
    { "id": "start", "type": "shape", "data": { "shape": "terminal", "label": "Keranjang" } },
    { "id": "alamat", "type": "shape", "data": { "shape": "io", "label": "Isi alamat & kurir" } },
    { "id": "stok", "type": "shape", "data": { "shape": "decision", "label": "Stok cukup?" } },
    { "id": "bayar", "type": "shape", "data": { "shape": "process", "label": "Buat invoice & bayar" } },
    { "id": "habis", "type": "shape", "data": { "shape": "display", "label": "Tampilkan stok habis", "color": "#ef4444" } },
    { "id": "selesai", "type": "shape", "data": { "shape": "terminal", "label": "Pesanan dibuat", "color": "#10b981" } }
  ],
  "edges": [
    { "id": "e1", "source": "start", "target": "alamat" },
    { "id": "e2", "source": "alamat", "target": "stok" },
    { "id": "e3", "source": "stok", "target": "bayar", "label": "Ya" },
    { "id": "e4", "source": "stok", "target": "habis", "label": "Tidak" },
    { "id": "e5", "source": "bayar", "target": "selesai" }
  ]
}
```

## PRD

File `docs/prd-<fitur>.md` berisi bagian-bagian berikut:
- tujuan,
- pengguna,
- alur (embed flow),
- kebutuhan (checklist),
- API (embed API contract),
- data (embed tabel ERD),
- kriteria selesai (tabel),
- di luar cakupan.

````markdown
# PRD: Checkout

## Tujuan

Pelanggan bisa menyelesaikan pembelian dari keranjang dalam satu halaman.

## Alur

```embed
doc: flows/checkout.canvas.json
```

## Kebutuhan

- [ ] Alamat tersimpan bisa dipilih ulang
- [ ] Stok dicek ulang sebelum invoice dibuat

## Kriteria selesai

| Kasus | Hasil |
| --- | --- |
| Stok cukup | Invoice dibuat, pelanggan diarahkan ke pembayaran |
| Stok habis | Pesan <span style="color:#ef4444">stok habis</span>, keranjang tidak berubah |

## Di luar cakupan

- Voucher dan poin
````

## Design system

File `design-system.md` berisi tabel token dan blok kode. Ambil nilainya dari kode (CSS variables, konfigurasi Tailwind, theme); jangan mengarang.

````markdown
# Design system

## Warna

| Token | Nilai | Pemakaian |
| --- | --- | --- |
| `primary` | `#7c3aed` | Tombol utama, link |
| `danger` | `#ef4444` | Error, aksi berbahaya |

## Tipografi

| Token | Ukuran | Berat | Tinggi baris |
| --- | --- | --- | --- |
| `heading-1` | 32px | 700 | 1.2 |
| `body` | 15px | 400 | 1.6 |

## Spacing

```css
--space-1: 4px;
--space-2: 8px;
--space-4: 16px;
```

## Komponen

| Komponen | Varian | Catatan |
| --- | --- | --- |
| Button | primary, secondary, danger | Tinggi 36px, radius 8px |
````

## ERD dari skema

Baca skema (migrasi SQL, Prisma, model ORM), lalu tulis `data/erd.canvas.json`:
- satu node `table` per tabel, dengan id `tbl_<nama>`,
- satu edge per foreign key dengan `relation` dan `sourceColumn`/`targetColumn` (`c_<nama kolom>`); arahnya dari tabel yang memegang FK ke tabel yang dirujuk,
- gunakan nama tabel dan tipe persis seperti di skema.

```json
{
  "specsight": 1,
  "name": "ERD",
  "nodes": [
    { "id": "tbl_users", "type": "table", "data": { "name": "users", "columns": [
      { "name": "id", "type": "bigserial", "pk": true },
      { "name": "email", "type": "varchar(255)", "unique": true }
    ] } },
    { "id": "tbl_orders", "type": "table", "data": { "name": "orders", "columns": [
      { "name": "id", "type": "bigserial", "pk": true },
      { "name": "user_id", "type": "bigint", "fk": true },
      { "name": "total", "type": "numeric(12,2)" }
    ] } }
  ],
  "edges": [
    { "id": "fk_orders_user", "source": "tbl_orders", "target": "tbl_users", "data": { "relation": "n-1", "sourceColumn": "c_user_id", "targetColumn": "c_id" } }
  ]
}
```

## API contract dari route

Baca definisi route dan validasinya, lalu tulis `api/<modul>.canvas.json`:
- satu node `api` per endpoint, dengan id `api_<nama>`,
- body contoh realistis sesuai validasi,
- response untuk status sukses dan error yang benar-benar dikembalikan kode.

Kelompokkan endpoint per modul dengan `frame`, lalu embed setiap endpoint di PRD.

## Sequence untuk integrasi

Gunakan node `sequence` dengan `data.source` Mermaid (lihat canvas-format.md) untuk alur seperti login OAuth, webhook pembayaran, atau worker antrean. Satu sequence untuk satu skenario. Gunakan `alt`/`else` untuk cabang error.
