import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `npm run dev`: API dari server Specsight (examples/.specsight) di port 8787
  // file .specsight/ diurus server Specsight (SSE); tanpa ini Vite me-reload halaman setiap file berubah
  server: { proxy: { '/api': 'http://127.0.0.1:8787' }, watch: { ignored: ['**/.specsight/**'] } },
})
