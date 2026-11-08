import { useCallback, useEffect, useRef, useState } from 'react'
import type Anthropic from '@anthropic-ai/sdk'
import { useReactFlow } from '@xyflow/react'
import { useDocStore } from '../store/useDocStore'
import { canvasContext, executeTool, TOOL_LABEL } from './canvasTools'
import type { ChatItem, ChatState, ToolActivity } from '../types'
import { uid } from '../lib/id'
import { emptyChat, loadChat, saveChat } from '../lib/chatStore'
import { getImageBase64 } from '../lib/imageStore'

type Msg = Anthropic.Beta.BetaMessageParam
type Block = Anthropic.Beta.BetaContentBlock
type ServerEvent =
  | { type: 'thinking' | 'text'; text: string }
  | { type: 'tool_start'; name: string }
  | { type: 'reset' }
  | { type: 'message'; content: Block[]; stop_reason: string | null; stop_details: { category?: string | null; explanation?: string | null } | null; model: string }
  | { type: 'error'; message: string }

const MAX_STEPS = 25
export const MAX_IMAGES = 4
const VISION_MAX_SIDE = 1568

/** Node gambar yang sedang dipilih → ikut dikirim ke AI. */
export const selectedImageNodes = () =>
  useDocStore.getState().nodes.filter((n) => n.selected && n.type === 'image').slice(0, MAX_IMAGES) as Extract<ReturnType<typeof useDocStore.getState>['nodes'][number], { type: 'image' }>[]
type AssistantItem = Extract<ChatItem, { role: 'assistant' }>

/**
 * Gambar dari giliran sebelumnya diganti placeholder teks sebelum dikirim, supaya base64 tidak
 * dikirim ulang tiap giliran (hemat token & tetap di bawah batas body). Mulai `turnStart`
 * (giliran berjalan) tetap utuh. Riwayat yang disimpan tidak diubah.
 */
export function stripOldImages(api: Msg[], turnStart: number): Msg[] {
  return api.map((m, i) => {
    if (i >= turnStart || m.role !== 'user' || typeof m.content === 'string' || !m.content.some((b) => b.type === 'image')) return m
    return { ...m, content: m.content.map((b) => (b.type === 'image' ? { type: 'text' as const, text: '[image from an earlier turn omitted; the node is still on the canvas]' } : b)) }
  })
}

async function* readSSE(res: Response): AsyncGenerator<ServerEvent> {
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i)
      buf = buf.slice(i + 2)
      const line = chunk.split('\n').find((l) => l.startsWith('data: '))
      if (line) yield JSON.parse(line.slice(6)) as ServerEvent
    }
  }
}

export function useAgent() {
  const currentId = useDocStore((s) => s.currentId)
  const [chat, setChatLocal] = useState<ChatState>(emptyChat)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false) // guard sinkron: cegah dobel kirim sebelum re-render
  const abortRef = useRef<AbortController | null>(null)
  const chatRef = useRef(chat)
  const { fitView } = useReactFlow()

  // ganti dokumen → muat chat dokumen itu dari IndexedDB
  useEffect(() => {
    abortRef.current?.abort()
    let alive = true
    setLoaded(false)
    chatRef.current = emptyChat()
    setChatLocal(chatRef.current)
    if (currentId) loadChat(currentId).then((c) => { if (alive) { chatRef.current = c; setChatLocal(c); setLoaded(true) } })
    return () => { alive = false }
  }, [currentId])

  const docIdRef = useRef(currentId)
  docIdRef.current = currentId
  // ownerDoc: giliran agent milik dokumen ini; jika user sudah pindah dokumen, abaikan update
  // (mencegah riwayat chat dokumen baru tertimpa/terhapus oleh giliran yang dibatalkan).
  const update = (fn: (c: ChatState) => ChatState, persist = false, ownerDoc = docIdRef.current) => {
    if (ownerDoc !== docIdRef.current) return
    chatRef.current = fn(chatRef.current)
    setChatLocal(chatRef.current)
    if (persist && docIdRef.current) void saveChat(docIdRef.current, chatRef.current)
  }
  const patchAssistant = (id: string, fn: (a: AssistantItem) => AssistantItem, persist = false, ownerDoc = docIdRef.current) =>
    update((c) => ({ ...c, items: c.items.map((it) => (it.id === id && it.role === 'assistant' ? fn(it) : it)) }), persist, ownerDoc)

  const send = useCallback(async (text: string) => {
    const prompt = text.trim()
    if (!prompt || busyRef.current || !loaded) return
    const ac = new AbortController()
    abortRef.current = ac
    busyRef.current = true
    setBusy(true)
    const doc = docIdRef.current
    const upd = (fn: (c: ChatState) => ChatState, persist = false) => update(fn, persist, doc)

    // Gambar terpilih → blok image (diletakkan sebelum teks)
    const imgNodes = selectedImageNodes()
    const imageBlocks: Anthropic.Beta.BetaContentBlockParam[] = []
    for (const n of imgNodes) {
      const b64 = await getImageBase64(n.data.imageId, VISION_MAX_SIDE).catch(() => null)
      if (!b64) continue
      imageBlocks.push({ type: 'text', text: `Attached image = canvas node "${n.id}" (${n.data.name}):` })
      imageBlocks.push({ type: 'image', source: { type: 'base64', media_type: b64.media_type as 'image/jpeg', data: b64.data } })
    }
    const userContent: Anthropic.Beta.BetaContentBlockParam[] = [...imageBlocks, { type: 'text', text: prompt }, { type: 'text', text: canvasContext() }]
    // Jika giliran sebelumnya dihentikan, pesan terakhir masih role user → gabungkan (history tetap append-only).
    const prev = chatRef.current.api
    const last = prev.at(-1)
    let api: Msg[] =
      last?.role === 'user'
        ? [...prev.slice(0, -1), { role: 'user', content: [...(typeof last.content === 'string' ? [{ type: 'text' as const, text: last.content }] : last.content), ...userContent] }]
        : [...prev, { role: 'user', content: userContent }]
    const turnStart = last?.role === 'user' ? prev.length - 1 : prev.length

    const aId = uid('a')
    const patch = (fn: (a: AssistantItem) => AssistantItem, persist = false) => patchAssistant(aId, fn, persist, doc)
    upd((c) => ({
      api,
      items: [
        ...c.items,
        { id: uid('u'), role: 'user', text: prompt, ...(imgNodes.length ? { images: imgNodes.map((n) => n.data.imageId) } : {}) },
        {
          id: aId, role: 'assistant', text: '', thinking: '', done: false,
          tools: imageBlocks.length ? [{ id: uid('t'), name: 'vision', summary: `Membaca ${imageBlocks.length / 2} gambar`, ok: true }] : [],
        },
      ],
    }), true)

    let snapshotTaken = false
    let changedCanvas = false
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: stripOldImages(api, turnStart) }),
          signal: ac.signal,
        })
        if (!res.ok || !res.body) throw new Error(`Server agent tidak merespons (${res.status}). Pastikan \`npm run dev\` menjalankan server API.`)

        // simpan panjang teks sebelum langkah ini supaya event "reset" bisa membatalkan output parsial
        const before = chatRef.current.items.find((i) => i.id === aId) as AssistantItem
        const mark = { text: before.text, thinking: before.thinking, tools: before.tools.length }
        const stepTools: string[] = []
        let final: Extract<ServerEvent, { type: 'message' }> | null = null
        let sepPending = before.text.length > 0

        for await (const ev of readSSE(res)) {
          if (ev.type === 'text') {
            const add = (sepPending ? '\n\n' : '') + ev.text
            sepPending = false
            patch((a) => ({ ...a, text: a.text + add }))
          } else if (ev.type === 'thinking') {
            patch((a) => ({ ...a, thinking: a.thinking + ev.text }))
          } else if (ev.type === 'tool_start') {
            const t: ToolActivity = { id: uid('t'), name: ev.name, summary: `${TOOL_LABEL[ev.name] ?? ev.name}…`, ok: null }
            stepTools.push(t.id)
            patch((a) => ({ ...a, tools: [...a.tools, t] }))
          } else if (ev.type === 'reset') {
            stepTools.length = 0
            patch((a) => ({ ...a, text: mark.text, thinking: mark.thinking, tools: a.tools.slice(0, mark.tools) }))
          } else if (ev.type === 'message') final = ev
          else if (ev.type === 'error') throw new Error(ev.message)
        }
        if (!final) throw new Error('Stream terputus sebelum selesai.')

        const toolUses = final.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
        if (final.stop_reason === 'max_tokens' && toolUses.length)
          throw new Error('Respons terpotong (max_tokens) saat menulis input tool. Coba minta bagian yang lebih kecil.')

        api = [...api, { role: 'assistant', content: final.content as Anthropic.Beta.BetaContentBlockParam[] }]

        if (final.stop_reason === 'refusal') {
          upd((c) => ({ ...c, api }), true)
          patch((a) => ({ ...a, error: `Permintaan ditolak oleh filter keamanan${final.stop_details?.category ? ` (${final.stop_details.category})` : ''}.` }))
          break
        }
        if (!toolUses.length) { upd((c) => ({ ...c, api }), true); break }

        if (docIdRef.current !== doc) throw new Error('Dokumen berganti — giliran agent dihentikan.')
        if (!snapshotTaken) { useDocStore.getState().snapshot(); snapshotTaken = true } // satu langkah undo per giliran agent
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = toolUses.map((tu, i) => {
          const r = executeTool(tu.name, tu.input)
          changedCanvas ||= r.changed
          const actId = stepTools[i]
          patch((a) => ({
            ...a,
            tools: actId
              ? a.tools.map((t) => (t.id === actId ? { ...t, summary: r.summary, ok: r.ok } : t))
              : [...a.tools, { id: uid('t'), name: tu.name, summary: r.summary, ok: r.ok }],
          }))
          return { type: 'tool_result', tool_use_id: tu.id, content: r.content, ...(r.ok ? {} : { is_error: true }) }
        })
        api = [...api, { role: 'user', content: results }]
        upd((c) => ({ ...c, api }), true)
        if (changedCanvas && docIdRef.current === doc) setTimeout(() => fitView({ padding: 0.2, duration: 500 }), 60)
        if (step === MAX_STEPS - 1) patch((a) => ({ ...a, error: 'Batas langkah agent tercapai.' }))
      }
    } catch (err) {
      if (ac.signal.aborted) patch((a) => ({ ...a, error: 'Dihentikan.' }))
      else patch((a) => ({ ...a, error: (err as Error).message }))
    } finally {
      patch((a) => ({ ...a, done: true, tools: a.tools.map((t) => (t.ok === null ? { ...t, ok: false, summary: `${t.summary.replace(/…$/, '')} (batal)` } : t)) }), true)
      busyRef.current = false
      setBusy(false)
      if (abortRef.current === ac) abortRef.current = null
      if (changedCanvas && docIdRef.current === doc) setTimeout(() => fitView({ padding: 0.2, duration: 500 }), 80)
    }
  }, [loaded, fitView])

  const stop = useCallback(() => abortRef.current?.abort(), [])
  const clear = useCallback(() => {
    abortRef.current?.abort()
    update(() => ({ api: [], items: [] }), true)
  }, [])

  return { items: chat.items, busy, loaded, send, stop, clear }
}
