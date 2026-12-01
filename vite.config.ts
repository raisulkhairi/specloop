import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `npm run dev`: API from the Specsight server (examples/.specsight) on port 8787
  // .specsight/ files are handled by the Specsight server (SSE); without this Vite reloads the page on every file change
  server: { proxy: { '/api': 'http://127.0.0.1:8787' }, watch: { ignored: ['**/.specsight/**'] } },
})
