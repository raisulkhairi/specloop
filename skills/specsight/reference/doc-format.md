# Format Doc (`*.md`)

Doc adalah file Markdown GFM biasa di `.specsight/`. Isinya bisa dibaca di GitHub maupun editor lain.

## Yang didukung editor

- Judul `#` sampai `######`, paragraf, **tebal**, *miring*, ~~coret~~, `kode`
- Daftar `-` dan `1.`, bersarang dengan indentasi 2 spasi
- Checklist `- [ ]` / `- [x]`
- Tabel GFM
- Kutipan `>` dan garis `---`
- Blok kode berbahasa: ```` ```ts ````
- Link `[teks](url)`

### Format tambahan (potongan HTML)

Format yang tidak ada di Markdown ditulis persis dengan bentuk berikut:

| Format | Tulis |
| --- | --- |
| Warna teks | `<span style="color:#ef4444">teks</span>` |
| Ukuran huruf | `<span style="font-size:18px">teks</span>` |
| Warna + ukuran | `<span style="color:#ef4444;font-size:18px">teks</span>` |
| Sorotan | `<mark style="background:#fde68a">teks</mark>` |
| Garis bawah | `<u>teks</u>` |
| Rata tengah/kanan | `<p align="center">teks</p>`, `<h2 align="right">Judul</h2>` |

Warna selalu ditulis dalam hex huruf kecil.

## Embed elemen kanvas

Bagian kanvas bisa ditampilkan langsung di Doc. Isinya selalu versi terbaru dari file kanvasnya:

````markdown
## Alur login

```embed
doc: flows/login.canvas.json
```

## Kontrak endpoint

```embed
doc: api/auth.canvas.json
node: api_login
```
````

- `doc:` berisi path file kanvas, relatif terhadap `.specsight/`.
- `node:` berisi id elemen. Tanpa `node:`, yang ditampilkan seluruh kanvas.
- Embed paling berguna untuk API contract, tabel ERD, sequence, dan flowchart.

## Link ke file atau elemen lain

```markdown
Lihat [alur login](#/f/flows/login.canvas.json) dan [langkah validasi](#/f/flows/login.canvas.json?node=valid).
```

Path di link di-encode per segmen; spasi ditulis `%20`. Jangan menulis `http://localhost:…` karena port server bisa berubah.

## Yang tidak didukung (akan hilang bila developer mengedit Doc)

- Gambar Markdown `![]()`
- Footnote `[^1]`
- Definisi link referensi `[x]: url`
- HTML di luar potongan di atas

`check` menandai konten ini sebagai error. Bila tetap ada, browser menampilkan peringatan dan meminta konfirmasi sebelum menyimpan. Hindari konten-konten tersebut. Untuk gambar, minta developer menempelkannya ke kanvas lalu embed node gambarnya.
