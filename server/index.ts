/**
 * Specsight server for one project: `npm start -- --dir <project>/.specsight [--port 8787]`.
 * Serves the UI (dist/) and the file API; only listens on 127.0.0.1.
 */
import express from 'express'
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createFileStore } from './files.ts'
import { createApp } from './app.ts'
import { watchDir } from './watch.ts'
import { ensureDir, listenFree, parseArgs, removeRuntime, writeRuntime } from './boot.ts'

const DIST = fileURLToPath(new URL('../dist', import.meta.url))
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }

const { dir, port } = parseArgs(process.argv.slice(2), process.env, process.cwd())
await ensureDir(dir)

const store = createFileStore(dir)
const { app, emit } = createApp({ store, info: { dir, project: basename(dirname(dir)), version: pkg.version } })
const stopWatch = await watchDir(store, emit)

if (existsSync(DIST)) {
  app.use(express.static(DIST))
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api/') ? res.sendFile(join(DIST, 'index.html')) : next()))
} else {
  console.warn('The dist/ folder does not exist yet — only the API is running. Run `npm run build` first, or `npm run dev` for development.')
}

const { server, port: actual } = await listenFree(createServer(app), port)
await writeRuntime(dir, actual)
if (actual !== port) console.warn(`Port ${port} is already in use, using ${actual}.`)
console.log(`Specsight → http://localhost:${actual}  (${dir})`)

let stopping = false
const stop = () => {
  if (stopping) return
  stopping = true
  stopWatch()
  removeRuntime(dir)
  server.closeAllConnections()
  server.close(() => process.exit(0))
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('exit', () => removeRuntime(dir))
