/** Contoh prompt untuk AI Agent (dipakai panel AI di Editor & kotak chat di Home). */
export const SUGGESTIONS = [
  { label: 'Flowchart login + code JavaScript', prompt: 'Buatkan flowchart login dengan validasi password + code block JavaScript-nya' },
  { label: 'Algoritma bubble sort + Python', prompt: 'Buat flowchart algoritma bubble sort beserta kode Python-nya' },
  { label: 'Sequence diagram login OAuth', prompt: 'Buat sequence diagram proses login OAuth dengan Google (user, browser, app server, Google)' },
  { label: 'Arsitektur e-commerce', prompt: 'Gambarkan arsitektur aplikasi e-commerce (gateway, service, database, cache)' },
  { label: 'Ubah foto sketsa jadi flowchart', prompt: 'Ubah gambar sketsa ini menjadi flowchart yang rapi' },
] as const

/** Starter khusus panel AI di Editor (konteks kanvas yang sedang dibuka). */
export const EDITOR_STARTERS = [
  'Paste screenshot/foto sketsa (Ctrl+V), pilih, lalu: “ubah gambar ini jadi flowchart”',
  ...SUGGESTIONS.slice(0, 3).map((s) => s.prompt),
  'Rapikan dan beri warna yang konsisten pada diagram ini',
]
