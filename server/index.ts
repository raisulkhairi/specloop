import 'dotenv/config'
import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import { AGENT_TOOLS } from '../shared/agentTools.ts'
import { SYSTEM_PROMPT } from './prompt.ts'
import { attachTerminal, SAFE_ID, writeCanvasContext, writeSelectedImage } from './terminal.ts'
import { attachBridge } from './bridge.ts'

type Provider = 'anthropic' | 'minimax'
const PROVIDER: Provider = process.env.AI_PROVIDER === 'anthropic' ? 'anthropic' : process.env.AI_PROVIDER === 'minimax' ? 'minimax' : process.env.AI_BASE_URL?.includes('minimax') ? 'minimax' : 'anthropic'
const MODEL = process.env.AI_MODEL ?? (PROVIDER === 'minimax' ? 'MiniMax-M3' : 'claude-opus-5-5')
const API_KEY = process.env.AI_API_KEY || process.env.ANTHROPIC_API_KEY
const BASE_URL = process.env.AI_BASE_URL || (PROVIDER === 'minimax' ? 'https://api.minimax.io/anthropic' : undefined)
const PORT = Number(process.env.PORT ?? 8787)

// MiniMax (endpoint kompatibel Anthropic) tidak mendukung field beta seperti eager_input_streaming
const PLAIN_TOOLS = AGENT_TOOLS.map(({ eager_input_streaming: _e, ...t }) => t) as Anthropic.Tool[]

// Dibuat saat request pertama, supaya server tetap jalan walau API key belum di-set.
let _client: Anthropic | null = null
const getClient = () => (_client ??= new Anthropic({ apiKey: API_KEY, baseURL: BASE_URL }))
const app = express()
app.use(express.json({ limit: '32mb' })) // gambar base64 ikut di riwayat

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, provider: PROVIDER, hasKey: Boolean(API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) })
})

attachBridge(app)

// Kanvas yang sedang dibuka, dibaca oleh `claude` di terminal. Hanya dari localhost.
app.put('/api/context', (req, res) => {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')) { res.status(403).end(); return }
  const { name, nodes, edges } = req.body ?? {}
  if (!Array.isArray(nodes) || !Array.isArray(edges)) { res.status(400).json({ error: 'nodes & edges wajib diisi' }); return }
  writeCanvasContext({ name, nodes, edges })
  res.json({ ok: true })
})

// Gambar yang sedang dipilih → file di .syntext/images agar bisa dibuka `claude` (tool Read).
app.put('/api/context/image/:id', express.raw({ type: 'image/*', limit: '25mb' }), (req, res) => {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')) { res.status(403).end(); return }
  const id = String(req.params.id)
  if (!SAFE_ID.test(id) || !Buffer.isBuffer(req.body)) { res.status(400).json({ error: 'gambar tidak valid' }); return }
  try {
    writeSelectedImage(id, String(req.headers['content-type'] ?? '').split(';')[0], req.body)
    res.json({ ok: true })
  } catch (e) {
    res.status(415).json({ error: (e as Error).message })
  }
})

/**
 * Satu giliran model. Loop agent (eksekusi tool) berjalan di browser karena state kanvas ada di sana;
 * server hanya meneruskan stream dan menyimpan API key.
 * Event SSE: thinking | text | tool_start | reset | message | error
 */
app.post('/api/agent', async (req, res) => {
  const messages = req.body?.messages as Anthropic.Beta.BetaMessageParam[] | undefined
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'messages wajib diisi' })
    return
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  const send = (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`)

  let current: ReturnType<Anthropic['beta']['messages']['stream']> | ReturnType<Anthropic['messages']['stream']> | null = null
  res.on('close', () => { if (!res.writableEnded) current?.abort() })

  // Dengan eager_input_streaming, input tool yang JSON-nya rusak membuat finalMessage() reject
  // (bukan APIError). Hanya kasus itu yang diulang, maksimal 2 kali.
  for (let attempt = 0; ; attempt++) {
    try {
      current = PROVIDER === 'minimax'
        ? getClient().messages.stream({
          model: MODEL,
          max_tokens: 32000,
          system: SYSTEM_PROMPT,
          ...(MODEL.includes('Flash') ? {} : { thinking: { type: 'adaptive' as const } }), // M3.1-Flash: thinking selalu aktif
          tools: PLAIN_TOOLS,
          messages: messages as Anthropic.MessageParam[],
        })
        : getClient().beta.messages.stream({
        model: MODEL,
        max_tokens: 32000,
        system: SYSTEM_PROMPT,
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        cache_control: { type: 'ephemeral' },
        tools: AGENT_TOOLS,
        messages,
      })

      for await (const ev of current) {
        if (ev.type === 'content_block_start' && ev.content_block.type === 'tool_use') {
          send({ type: 'tool_start', name: ev.content_block.name })
        } else if (ev.type === 'content_block_delta') {
          if (ev.delta.type === 'text_delta') send({ type: 'text', text: ev.delta.text })
          else if (ev.delta.type === 'thinking_delta') send({ type: 'thinking', text: ev.delta.thinking })
        }
      }
      const msg = await current.finalMessage()
      send({ type: 'message', content: msg.content, stop_reason: msg.stop_reason, stop_details: msg.stop_details ?? null, model: msg.model, usage: msg.usage })
      break
    } catch (err) {
      if (res.destroyed) return
      if (err instanceof Anthropic.APIUserAbortError) return
      if (err instanceof Anthropic.AuthenticationError) {
        send({ type: 'error', message: 'API key AI tidak valid atau belum di-set. Isi AI_API_KEY di file .env lalu restart server.' })
      } else if (err instanceof Anthropic.RateLimitError) {
        send({ type: 'error', message: 'Rate limit tercapai — coba lagi sebentar lagi.' })
      } else if (err instanceof Anthropic.APIError) {
        send({ type: 'error', message: `API error ${err.status ?? ''}: ${err.message}` })
      } else if (attempt < 2 && err instanceof Anthropic.AnthropicError && /parse tool parameter JSON/i.test(err.message)) {
        send({ type: 'reset' })
        continue
      } else {
        const m = (err as Error).message ?? String(err)
        send({ type: 'error', message: /credential|api key|apiKey|authToken/i.test(m) ? 'AI_API_KEY belum di-set. Salin .env.example ke .env, isi key-nya, lalu restart `npm run dev`.' : m })
      }
      break
    }
  }
  res.end()
})

// Produksi (`npm run build && npm start`): sajikan hasil build Vite dari server yang sama.
const DIST = fileURLToPath(new URL('../dist', import.meta.url))
if (existsSync(DIST)) app.use(express.static(DIST))

const server = app.listen(PORT, () => console.log(`Syntext agent server → http://localhost:${PORT}  (provider: ${PROVIDER}, model: ${MODEL})`))
attachTerminal(server)
