# Format file kanvas (`*.canvas.json`)

Satu file berisi satu kanvas. Path-nya relatif terhadap `.specsight/`, misalnya `flows/login.canvas.json`.

```json
{
  "specsight": 1,
  "name": "Login",
  "nodes": [
    { "id": "start", "type": "shape", "data": { "shape": "terminal", "label": "Start" } },
    { "id": "valid", "type": "shape", "data": { "shape": "decision", "label": "Valid?" } }
  ],
  "edges": [
    { "id": "e1", "source": "start", "target": "valid" }
  ]
}
```

## Aturan umum

- **Tulis hanya yang perlu.** Field yang dikosongkan diisi default: warna, ukuran, dan tinggi tabel/API/tree/sequence dihitung dari isinya.
- **`position` boleh dikosongkan.** Node tanpa posisi ditata otomatis saat file pertama kali dibuka di browser, lalu posisinya disimpan ke file. Node yang sudah punya posisi tidak dipindah. Jadi untuk diagram baru, kosongkan saja semua posisi.
- **Id node harus unik dan mudah dibaca** (`start`, `login_api`, `tbl_users`). Id dipakai oleh edge, embed di Doc (`node: login_api`), dan link elemen.
- **Edge** cukup berisi `source` dan `target`. Tanpa `id`, id-nya otomatis `e_<source>_<target>`.
- **Jangan menulis** `measured`, `selected`, `dragging`, atau `internals`. Field itu milik editor dan akan dibuang.
- Setelah developer mengedit di browser, file ditulis ulang secara rapi (indentasi 2 spasi). Isinya tetap ringkas: hanya field yang berbeda dari default yang ditulis.
- Node yang tidak valid (type tidak dikenal, id duplikat) dan edge ke node yang tidak ada **dibuang**. Periksa dengan `specsight.sh check`.

## Shape (flowchart)

```json
{ "id": "bayar", "type": "shape", "data": { "shape": "process", "label": "Proses pembayaran" } }
```

`shape` bisa berisi:
- `terminal`: start/end
- `process`: langkah
- `decision`: ya/tidak, dengan tepat dua edge keluar berlabel
- `io`: input/output pengguna
- `document`, `multidoc`
- `database`
- `subroutine`: sub-proses
- `manual_input`, `preparation`, `manual_op`
- `delay`
- `display`: tampilan ke pengguna
- `connector`, `offpage`
- `merge`
- `annotation`

Utamakan empat bentuk dasar (`terminal`, `process`, `decision`, `io`). `color` opsional dan berupa hex, misalnya `"#10b981"`.

## Edge

```json
{
  "nodes": [
    { "id": "a", "type": "shape", "data": { "shape": "decision", "label": "Stok ada?" } },
    { "id": "b", "type": "shape", "data": { "shape": "process", "label": "Kirim" } },
    { "id": "c", "type": "shape", "data": { "shape": "display", "label": "Habis", "color": "#ef4444" } }
  ],
  "edges": [
    { "id": "ya", "source": "a", "target": "b", "label": "Ya", "data": { "color": "#10b981" } },
    { "id": "tidak", "source": "a", "target": "c", "label": "Tidak", "data": { "dashed": true } }
  ]
}
```

Isi `data` (semuanya opsional):

| Field | Nilai | Default |
| --- | --- | --- |
| `line` | `step`, `straight`, `curve` | `step` |
| `dashed` | `true` / `false` | `false` |
| `arrow` | `end`, `both`, `none` | `end` |
| `color` | hex | `#8b93a7` |
| `animated` | `true` / `false` | `false` |

## Sequence diagram

Tulis sumbernya sebagai Mermaid `sequenceDiagram` (tanpa baris `sequenceDiagram`) di `data.source`:

```json
{ "id": "seq_login", "type": "sequence", "data": { "source": "title: Login\nactor User\nparticipant Web\nparticipant API\ndatabase DB\nUser->>Web: Isi email & password\nWeb->>API: POST /login\nAPI->>DB: cari user\nDB-->>API: user\nalt password benar\n  API-->>Web: 200 + token\nelse salah\n  API-->>Web: 401\nend\nWeb-->>User: hasil" } }
```

Aturan Mermaid-nya:
- **Participant:** `participant`, `actor`, `database`, atau `queue`.
- **Pesan:**
  - `->>`: panggilan,
  - `-->>`: balasan,
  - `-)`: async/event.
- **Fragmen:** `alt`/`else`/`end`, `opt`, `loop`, `par`.
- **Catatan:** `Note over A,B: teks`.

Setelah developer mengedit sequence di browser, file menyimpan data terstruktur (`participants`, `messages`) dan tidak lagi berupa `source`.

## Tabel (ERD)

```json
{
  "nodes": [
    { "id": "users", "type": "table", "data": { "name": "users", "columns": [
      { "name": "id", "type": "bigserial", "pk": true },
      { "name": "email", "type": "varchar(255)", "unique": true }
    ] } },
    { "id": "orders", "type": "table", "data": { "name": "orders", "columns": [
      { "name": "id", "type": "bigserial", "pk": true },
      { "name": "user_id", "type": "bigint", "fk": true },
      { "name": "note", "type": "text", "nullable": true }
    ] } }
  ],
  "edges": [
    { "id": "orders_users", "source": "orders", "target": "users", "data": { "relation": "n-1", "sourceColumn": "c_user_id", "targetColumn": "c_id" } }
  ]
}
```

- **Id kolom** otomatis `c_<nama kolom>`. Pakai id itu di `sourceColumn`/`targetColumn` supaya garis relasi menempel ke baris kolomnya.
- **`relation`:**
  - `1-1`,
  - `1-n`,
  - `n-1`: banyak baris sumber → satu baris tujuan,
  - `n-n`.
- **Field kolom opsional:** `pk`, `fk`, `unique`, `nullable`, `note`.

## API contract

```json
{ "id": "api_login", "type": "api", "data": {
  "title": "Login", "method": "POST", "url": "/api/v1/login",
  "description": "Tukar email & password dengan token.",
  "headers": "Content-Type: application/json",
  "query": "",
  "body": "{\n  \"email\": \"budi@mail.com\",\n  \"password\": \"rahasia123\"\n}",
  "responses": [
    { "status": 200, "body": "{\n  \"token\": \"eyJ...\"\n}" },
    { "status": 401, "description": "Email atau password salah", "body": "{\n  \"error\": \"INVALID_CREDENTIALS\"\n}" }
  ]
} }
```

- **`headers` dan `query`:** satu baris per entri, `Key: value  # catatan`.
- **`responses`:** `description` default diisi dari status (200 → OK), dan id otomatis `<node>_r1`, `<node>_r2`, dan seterusnya.

## Struktur folder (tree)

```json
{ "id": "struktur", "type": "tree", "data": { "title": "Struktur project", "source": "app/\n  src/\n    routes/\n      auth.ts  # login & register\n    db.ts\n  package.json" } }
```

Indentasi 2 spasi. Akhiran `/` menandai folder. `# teks` menjadi catatan.

## Swimlane

```json
{
  "nodes": [
    { "id": "pesan", "type": "shape", "data": { "shape": "process", "label": "Pesan barang" } },
    { "id": "cek", "type": "shape", "data": { "shape": "decision", "label": "Stok ada?" } },
    { "id": "lajur", "type": "swimlane", "data": { "title": "Pemesanan", "lanes": [
      { "label": "Pelanggan", "members": ["pesan"] },
      { "label": "Sistem", "members": ["cek"] }
    ] } }
  ],
  "edges": [{ "id": "e1", "source": "pesan", "target": "cek" }]
}
```

- Setiap lane berisi `label` dan `members` (id node yang dikerjakan aktor itu).
- `orientation` bisa `horizontal` (default) atau `vertical`.

## Frame (grup)

```json
{
  "nodes": [
    { "id": "api_gw", "type": "shape", "data": { "shape": "process", "label": "API Gateway" } },
    { "id": "auth_svc", "type": "shape", "data": { "shape": "process", "label": "Auth service" } },
    { "id": "backend", "type": "frame", "data": { "title": "Backend", "members": ["api_gw", "auth_svc"] } }
  ],
  "edges": [{ "id": "e1", "source": "api_gw", "target": "auth_svc" }]
}
```

Pakai frame untuk lapisan arsitektur atau fase proses. Tidak perlu untuk diagram kecil (kurang dari 6 node).

## Code block

```json
{ "id": "hash_pw", "type": "code", "data": { "title": "auth.ts", "language": "typescript", "code": "export const hash = (pw: string) => bcrypt.hash(pw, 12)\n" } }
```

`language` bisa berisi `javascript`, `typescript`, `python`, `java`, `cpp`, `sql`, `html`, `css`, atau `json`.

## Sticky note, teks, komentar

```json
{ "id": "catatan", "type": "sticky", "data": { "text": "Rate limit: 5x / 15 menit", "color": "#fde68a" } }
```

```json
{ "id": "judul", "type": "text", "data": { "text": "Alur Login", "fontSize": 28 } }
```

```json
{
  "nodes": [
    { "id": "cek", "type": "shape", "data": { "shape": "decision", "label": "Token valid?" } },
    { "id": "tanya", "type": "comment", "data": { "target": "cek", "text": "Perlu cek expiry juga?" } }
  ],
  "edges": []
}
```

- **Komentar dengan `target`** menempel ke node tersebut.
- **Balasan developer** tersimpan di `data.thread` (`[{ "id", "text", "at" }]`). Bacalah thread ini untuk melihat feedback.
- **Referensi elemen** di dalam teks komentar berbentuk `@[Label](id_node)`.

## Gambar

`{ "type": "image", "data": { "imageId": "img_abc.png", "name": "mockup.png" }, "width": 480, "height": 300 }`

File gambarnya ada di `.specsight/assets/<imageId>`. Biasanya gambar ditambahkan developer lewat paste di browser.
