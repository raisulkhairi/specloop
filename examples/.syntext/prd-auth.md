# PRD: Login

## Tujuan

Pengguna bisa masuk dengan email dan password, lalu diarahkan ke dashboard.

## Alur

```embed
doc: flows/login.canvas.json
```

## Validasi

```embed
doc: flows/login.canvas.json
node: valid
```

- [x] Email wajib diisi dan berformat email
- [x] Password minimal 8 karakter
- [ ] Batasi 5 percobaan gagal per 15 menit

## Kriteria selesai

| Kasus | Hasil |
| --- | --- |
| Email & password benar | Masuk ke dashboard |
| Password salah | Pesan <span style="color:#ef4444">error</span> tanpa membocorkan field yang salah |
