/**
 * MCP server (stdio) yang dijalankan oleh `claude` di terminal. Mengekspos tool kanvas
 * (shared/agentTools.ts) dan meneruskannya ke server Syntext → browser.
 * Protokol: JSON-RPC 2.0, satu pesan per baris.
 */
import { createInterface } from 'node:readline'
import { AGENT_TOOLS } from '../shared/agentTools.ts'

const API = process.env.CANVAS_API ?? 'http://localhost:8787'
const TOOLS = AGENT_TOOLS.map((t) => ({ name: t.name, description: t.description ?? '', inputSchema: t.input_schema }))

const reply = (id: unknown, result: unknown) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
const fail = (id: unknown, code: number, message: string) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n')

async function callTool(name: string, args: unknown) {
  try {
    const r = await fetch(`${API}/api/canvas/tool`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, input: args }) })
    const j = (await r.json()) as { ok: boolean; content: string }
    return { content: [{ type: 'text', text: j.content }], isError: !j.ok }
  } catch (e) {
    return { content: [{ type: 'text', text: `Server Syntext tidak terjangkau (${API}): ${(e as Error).message}` }], isError: true }
  }
}

createInterface({ input: process.stdin }).on('line', async (line) => {
  let m: { id?: unknown; method?: string; params?: any }
  try { m = JSON.parse(line) } catch { return }
  if (m.id === undefined) return // notifikasi (mis. notifications/initialized)
  switch (m.method) {
    case 'initialize':
      return reply(m.id, { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'canvas', version: '1.0.0' } })
    case 'ping': return reply(m.id, {})
    case 'tools/list': return reply(m.id, { tools: TOOLS })
    case 'tools/call':
      if (!TOOLS.some((t) => t.name === m.params?.name)) return fail(m.id, -32602, `Tool tidak dikenal: ${m.params?.name}`)
      return reply(m.id, await callTool(m.params.name, m.params.arguments))
    default: return fail(m.id, -32601, `Method tidak didukung: ${m.method}`)
  }
})
