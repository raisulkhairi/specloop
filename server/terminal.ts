import type { Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { WebSocketServer, type WebSocket, type RawData } from 'ws'
import * as pty from 'node-pty'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const CMD = process.env.TERMINAL_CMD || 'claude'
const PORT = Number(process.env.PORT ?? 8787)
const MCP_CONFIG = JSON.stringify({
  mcpServers: {
    canvas: { command: process.execPath, args: ['--import', 'tsx', join(ROOT, 'server/mcp.ts')], env: { CANVAS_API: `http://localhost:${PORT}` } },
  },
})
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

export const CONTEXT_DIR = join(ROOT, '.syntext')
export const CONTEXT_FILE = join(CONTEXT_DIR, 'current-canvas.json')
export const SELECTION_FILE = join(CONTEXT_DIR, 'selection.txt')
export const IMAGE_DIR = join(CONTEXT_DIR, 'images')

const IMAGE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }
export const SAFE_ID = /^[\w-]{1,80}$/

/** Simpan gambar yang sedang dipilih supaya bisa dilihat `claude` lewat tool Read. */
export function writeSelectedImage(imageId: string, type: string, data: Buffer) {
  const ext = IMAGE_EXT[type]
  if (!ext || !SAFE_ID.test(imageId)) throw new Error('gambar tidak didukung')
  mkdirSync(IMAGE_DIR, { recursive: true })
  writeFileSync(join(IMAGE_DIR, `${imageId}.${ext}`), data)
}
const listImageFiles = () => { try { return readdirSync(IMAGE_DIR) } catch { return [] } }

// Hook: sebelum tiap prompt, tambahkan elemen yang sedang dipilih ke konteks claude
const SETTINGS = JSON.stringify({
  hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: `[ -s "${SELECTION_FILE}" ] && cat "${SELECTION_FILE}" || true` }] }] },
})

const clip = (_k: string, v: unknown) => (typeof v === 'string' && v.length > 1500 ? v.slice(0, 1500) + '…[dipotong]' : v)

/** Teks yang disuntikkan ke setiap prompt oleh hook; kosong jika tidak ada yang dipilih. */
function describeSelection(doc: { nodes?: any[]; edges?: any[] }) {
  const nodes = (doc.nodes ?? []).filter((n) => n?.selected)
  const edges = (doc.edges ?? []).filter((e) => e?.selected)
  if (!nodes.length && !edges.length) return ''
  const lines = ['[Syntext] Elemen yang sedang dipilih (diklik) pengguna di kanvas saat ini. Jika pengguna bilang "ini", "yang ini", "elemen ini", yang dimaksud adalah:']
  const files = listImageFiles()
  for (const n of nodes) {
    lines.push(`- node id="${n.id}" type="${n.type}" posisi=(${Math.round(n.position?.x ?? 0)},${Math.round(n.position?.y ?? 0)}) ukuran=${Math.round(n.width ?? 0)}x${Math.round(n.height ?? 0)} data=${JSON.stringify(n.data ?? {}, clip)}`)
    const file = n.type === 'image' && files.find((f) => f.startsWith(`${n.data?.imageId}.`))
    if (file) lines.push(`  file gambar: ${join(IMAGE_DIR, file)} — WAJIB buka file ini dengan tool Read untuk melihat isi gambarnya sebelum menjawab atau mengerjakan perintah tentang gambar ini.`)
  }
  for (const e of edges) lines.push(`- edge id="${e.id}" ${e.source} → ${e.target}${e.label ? ` label="${e.label}"` : ''}`)
  return lines.join('\n') + '\n'
}

/** Simpan kanvas yang sedang dibuka supaya bisa dibaca `claude` di terminal. */
export function writeCanvasContext(doc: unknown) {
  mkdirSync(CONTEXT_DIR, { recursive: true })
  writeFileSync(CONTEXT_FILE, JSON.stringify(doc, null, 2))
  const d = doc as { nodes?: any[]; edges?: any[] }
  // hanya gambar yang sedang dipilih yang disimpan di disk
  const keep = new Set((d.nodes ?? []).filter((n) => n?.selected && n.type === 'image').map((n) => String(n.data?.imageId)))
  for (const f of listImageFiles()) if (!keep.has(f.replace(/\.[^.]+$/, ''))) rmSync(join(IMAGE_DIR, f), { force: true })
  writeFileSync(SELECTION_FILE, describeSelection(d))
}

const CONTEXT_PROMPT = `Kamu dijalankan dari terminal di dalam aplikasi Syntext (editor flowchart/kanvas). \
Dokumen kanvas yang sedang dibuka pengguna ada di ${CONTEXT_FILE} (JSON: name, nodes, edges; gambar diganti placeholder). \
File itu diperbarui otomatis setiap kali kanvas berubah, jadi baca ulang bila perlu. \
Elemen yang sedang dipilih pengguna disuntikkan otomatis ke setiap pesan mereka. Jika pengguna menyebut "kanvas", "diagram", "flowchart" atau "project yang dibuka", yang dimaksud adalah dokumen itu. \
File itu hanya salinan baca-saja. Untuk MELIHAT/MENGUBAH kanvas, pakai tool MCP "canvas" (mcp__canvas__get_canvas, add_nodes, update_nodes, delete_nodes, connect_nodes, delete_edges, auto_layout, clear_canvas): \
perubahan langsung muncul di editor dan bisa di-undo pengguna. Panggil get_canvas sebelum mengedit diagram yang sudah ada, dan auto_layout setelah menambah/menyambung banyak node. \
GAMBAR: jika pengguna memilih node gambar, path file gambarnya ikut disuntikkan ke pesan mereka; buka file itu dengan tool Read untuk melihat isinya. \
Kamu tidak bisa melihat gambar yang tidak dipilih — jika pengguna menyebut gambar yang tidak kamu lihat, minta mereka mengklik gambar itu di kanvas. \
Permintaan umum: ubah foto whiteboard/sketsa/screenshot diagram menjadi flowchart rapi (import_mermaid atau add_nodes + connect_nodes), salin kode dari screenshot ke code block, jelaskan atau beri anotasi gambar (sticky note di sampingnya). \
Salin teks gambar apa adanya, pertahankan struktur & cabangnya, letakkan hasil di samping gambar (jangan menimpanya), dan jangan pernah menghapus gambar pengguna kecuali diminta. Jika bagian gambar tidak terbaca, katakan saja, jangan menebak.`

// `claude` harus memakai sesi login (subscription), bukan API key → buang env yang mengalihkannya.
// Penanda sesi Claude Code induk (mis. server dijalankan dari dalam claude) juga dibuang: kalau terwarisi,
// `claude` di terminal mengira dirinya sub-sesi → "Transcript saving is off — inherited CLAUDE_CODE_CHILD_SESSION marker".
const STRIP = /^(ANTHROPIC_|AI_|CLAUDECODE$|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_CODE_(CHILD_SESSION|SESSION_ID|SESSION_ATTENDED|ENTRYPOINT|EXECPATH|MESSAGING_SOCKET|MESSAGING_TOKEN|SSE_PORT)$)/
function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !STRIP.test(k)) env[k] = v
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  return env
}

/** WebSocket /api/terminal → PTY yang menjalankan `claude` di folder project. Hanya untuk localhost. */
export function attachTerminal(server: Server) {
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== '/api/terminal') return // biarkan upgrade lain (mis. HMR) ditangani pihak lain
    const origin = req.headers.origin
    const ok = LOCAL_HOST.test(req.headers.host ?? '') && (!origin || LOCAL_HOST.test(new URL(origin).host))
    if (!ok) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, url))
  })

  wss.on('connection', (ws: WebSocket, _req: unknown, url: URL) => {
    const cols = Math.max(20, Number(url.searchParams.get('cols')) || 80)
    const rows = Math.max(5, Number(url.searchParams.get('rows')) || 24)
    let term: pty.IPty
    try {
      term = pty.spawn(CMD, CMD === 'claude' ? ['--append-system-prompt', CONTEXT_PROMPT, '--mcp-config', MCP_CONFIG, '--allowedTools', 'mcp__canvas', '--settings', SETTINGS] : [], { name: 'xterm-256color', cols, rows, cwd: ROOT, env: cleanEnv() })
    } catch (e) {
      ws.send(`\r\n\x1b[31mGagal menjalankan "${CMD}": ${(e as Error).message}\x1b[0m\r\n`)
      ws.close()
      return
    }
    term.onData((d) => ws.readyState === ws.OPEN && ws.send(d))
    term.onExit(({ exitCode }) => {
      if (ws.readyState === ws.OPEN) ws.send(`\r\n\x1b[90m[proses selesai, kode ${exitCode}]\x1b[0m\r\n`)
      ws.close()
    })
    ws.on('message', (raw: RawData) => {
      try {
        const m = JSON.parse(raw.toString())
        if (m.type === 'input' && typeof m.data === 'string') term.write(m.data)
        else if (m.type === 'resize' && m.cols > 0 && m.rows > 0) term.resize(Math.floor(m.cols), Math.floor(m.rows))
      } catch { /* abaikan pesan rusak */ }
    })
    ws.on('close', () => { try { term.kill() } catch { /* sudah mati */ } })
  })
}
