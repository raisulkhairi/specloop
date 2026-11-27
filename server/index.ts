import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PORT = Number(process.env.PORT ?? 8787)
const DIST = fileURLToPath(new URL('../dist', import.meta.url))

if (!existsSync(DIST)) {
  console.error('Folder dist/ belum ada. Jalankan `npm run build` dulu.')
  process.exit(1)
}

// Produksi (`npm run build && npm start`): sajikan hasil build Vite
const app = express()
app.use(express.static(DIST))
app.listen(PORT, () => console.log(`Syntext → http://localhost:${PORT}`))
