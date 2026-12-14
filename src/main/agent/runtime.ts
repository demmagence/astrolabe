import { randomUUID } from 'node:crypto'
import { app, ipcMain } from 'electron'
import {
  DEFAULT_MODELS,
  IPC_CHANNELS,
  type AgentEvent,
  type AgentModel,
  type AgentRequest
} from '@shared/ipc'
import { approvalMode } from '../db/approval'
import { getBusinessProfile, listLowStock } from '../db/repository'
import { executeLocalTool, LOCAL_TOOL_SCHEMAS, LOCAL_TOOL_TITLES } from './tools'

const PROXY_URL = (
  process.env.ASTROLABE_PROXY_URL || 'https://api-astrolabe.demmagence.biz.id'
).replace(/\/+$/, '')

const MODEL_CACHE_TTL_MS = 5 * 60 * 1000
let cachedModels: AgentModel[] | null = null
let cacheExpiresAt = 0

type Emit = (event: AgentEvent) => void

interface ChatToolCall {
  id?: string
  type?: string
  function?: {
    name?: string
    arguments?: string
  }
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: ChatToolCall[]
  tool_call_id?: string
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null
      tool_calls?: ChatToolCall[]
    }
  }>
  error?: string
}

class ProxyHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message)
  }
}

async function getAvailableModels(): Promise<AgentModel[]> {
  if (cachedModels && cachedModels.length > 0 && Date.now() < cacheExpiresAt) {
    return cachedModels
  }
  try {
    const res = await fetch(`${PROXY_URL}/models`, {
      signal: AbortSignal.timeout(8000)
    })
    if (res.ok) {
      const data = (await res.json()) as { models?: AgentModel[] }
      if (Array.isArray(data.models) && data.models.length > 0) {
        cachedModels = data.models
        cacheExpiresAt = Date.now() + MODEL_CACHE_TTL_MS
        return data.models
      }
    }
  } catch {
    // Fallback to cached or default models when offline or proxy unreachable.
  }
  return cachedModels && cachedModels.length > 0 ? cachedModels : DEFAULT_MODELS
}

function stripThinkBlocks(text: string): string {
  return text.replace(/<(think|thought)>[\s\S]*?<\/\1>/gi, '').trim()
}

function buildSystemPrompt(mode: 'ask' | 'read_only'): string {
  const profile = getBusinessProfile()
  const profileLines: string[] = []
  if (profile) {
    profileLines.push(
      `Konteks Usaha Pengguna: ${profile.businessName} (Bidang: ${profile.businessType}).`
    )
    if (profile.paymentMethods.length > 0) {
      profileLines.push(`Kanal pembayaran utama: ${profile.paymentMethods.join(', ')}.`)
    }
    if (profile.inventoryNotes) {
      profileLines.push(`Catatan bahan baku/pemasok rutin: ${profile.inventoryNotes}.`)
    }
  }

  const modeRule =
    mode === 'read_only'
      ? 'Mode saat ini adalah MODE BACA SAJA: kamu hanya boleh membaca dan menganalisis data lokal (get_sales_summary, check_low_stock, atau reconcile_qris_csv tanpa proposeAdjustment). Jangan mengajukan penulisan data.'
      : 'Mode saat ini adalah TANYA DULU (Human-in-the-Loop): kamu bebas membaca data lokal, dan untuk aksi tulis (reconcile_qris_csv dengan proposeAdjustment=true, draft_purchase_order, export_document_pdf) kamu harus memanggil tool terkait agar masuk ke antrean Persetujuan pemilik.'

  return [
    'Kamu adalah Astrolabe, asisten operasional dan keuangan lokal untuk UMKM Indonesia.',
    ...profileLines,
    'Jawab dengan bahasa Indonesia yang ringkas, jelas, akurat, dan profesional.',
    'Gunakan format Rupiah Indonesia (contoh: Rp18.450.000) saat menyebut nominal.',
    'Jika pengguna menanyakan pembukuan, penjualan, laba rugi, stok bahan baku, rekonsiliasi QRIS/CSV, Purchase Order, atau ekspor PDF, gunakan tool lokal yang tersedia—jangan mengarang angka.',
    modeRule
  ].join('\n')
}

async function callChatProxy(
  body: {
    model: string
    messages: ChatMessage[]
    tools?: typeof LOCAL_TOOL_SCHEMAS
    temperature: number
    max_tokens: number
  },
  signal: AbortSignal
): Promise<ChatCompletionResponse> {
  const res = await fetch(`${PROXY_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal
  })
  const text = await res.text()
  let parsed: ChatCompletionResponse = {}
  try {
    parsed = JSON.parse(text) as ChatCompletionResponse
  } catch {
    // Ignore non-JSON body on error.
  }
  if (!res.ok) {
    throw new ProxyHttpError(res.status, parsed.error || `HTTP ${res.status}`)
  }
  return parsed
}

async function runAgent(request: AgentRequest, emit: Emit, signal: AbortSignal): Promise<void> {
  const mode = approvalMode()
  const readOnly = mode === 'read_only'
  const messages: ChatMessage[] = [
    { role: 'system', content: buildSystemPrompt(mode) },
    { role: 'user', content: request.prompt }
  ]

  const maxIterations = 5
  for (let step = 0; step < maxIterations; step++) {
    signal.throwIfAborted()

    const response = await callChatProxy(
      {
        model: request.model,
        messages,
        tools: LOCAL_TOOL_SCHEMAS,
        temperature: 0.3,
        max_tokens: 1500
      },
      signal
    )

    const message = response.choices?.[0]?.message
    if (!message) {
      throw new Error('Respons model kosong.')
    }

    const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : []
    if (toolCalls.length === 0) {
      const cleaned = stripThinkBlocks(message.content ?? '')
      if (cleaned) {
        emit({ type: 'token', text: cleaned })
      }
      emit({ type: 'done' })
      return
    }

    messages.push({
      role: 'assistant',
      content: message.content ?? null,
      tool_calls: toolCalls
    })

    for (const call of toolCalls) {
      const callId = call.id || `tc-${randomUUID()}`
      const toolName = call.function?.name || 'unknown'
      const title = LOCAL_TOOL_TITLES[toolName] || toolName

      emit({ type: 'tool_call_start', id: callId, title })
      const started = performance.now()

      try {
        const rawArgs = call.function?.arguments ? JSON.parse(call.function.arguments) : {}
        const result = executeLocalTool(toolName, rawArgs, readOnly)
        const summary =
          typeof result.structuredContent.summary === 'string'
            ? result.structuredContent.summary
            : 'Selesai'
        const ms =
          typeof result.structuredContent.ms === 'number'
            ? result.structuredContent.ms
            : Math.ceil(performance.now() - started)

        emit({ type: 'tool_call_result', id: callId, success: true, summary, ms })

        if (result.structuredContent.status === 'pending_approval') {
          const approvalId =
            typeof result.structuredContent.approvalId === 'string'
              ? result.structuredContent.approvalId
              : undefined
          emit({ type: 'approval_required', id: callId, approvalId })
        }

        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: result.text
        })
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Gagal menjalankan alat lokal.'
        emit({
          type: 'tool_call_result',
          id: callId,
          success: false,
          summary: errMsg,
          ms: Math.ceil(performance.now() - started)
        })
        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: JSON.stringify({ error: errMsg })
        })
      }
    }
  }

  emit({
    type: 'token',
    text: 'Analisis alat lokal selesai. Periksa hasil pada kartu di atas atau panel kanan.'
  })
  emit({ type: 'done' })
}

export function registerAgent() {
  ipcMain.handle(IPC_CHANNELS.AGENT_MODELS, async () => await getAvailableModels())
  let active: AbortController | undefined
  let quitting = false

  app.on('before-quit', (event) => {
    if (!active) return
    event.preventDefault()
    quitting = true
    active.abort()
  })

  ipcMain.handle(
    IPC_CHANNELS.AGENT_PROMPT,
    async ({ sender, senderFrame }, request: AgentRequest) => {
      if (
        senderFrame !== sender.mainFrame ||
        active ||
        typeof request?.model !== 'string' ||
        !request.model.trim() ||
        typeof request.prompt !== 'string' ||
        !request.prompt.trim() ||
        request.prompt.length > 16000
      ) {
        throw new Error('Permintaan tidak valid atau agen sedang sibuk.')
      }

      const controller = new AbortController()
      active = controller
      const cancel = () => controller.abort()
      sender.once('destroyed', cancel)
      sender.once('did-start-navigation', cancel)

      let receivedText = false
      const emit: Emit = (event) => {
        if (controller.signal.aborted) return
        if (event.type === 'token' && event.text.trim()) receivedText = true
        if (
          event.type === 'error' &&
          !receivedText &&
          /\b(stok|bahan baku)\b/i.test(request.prompt) &&
          /\b(hampir habis|menipis|di bawah minimum)\b/i.test(request.prompt)
        ) {
          try {
            const items = listLowStock()
            const rows = items.map(
              (item) =>
                item.name +
                ' — ' +
                item.stock +
                ' ' +
                item.unit +
                ' (minimum ' +
                item.minStock +
                ')'
            )
            event.localStock = rows.join('\n') || 'Semua stok memenuhi batas minimum.'
          } catch {
            // Keep the original model error if SQLite is also unavailable.
          }
        }
        sender.send(IPC_CHANNELS.AGENT_EVENT, event)
      }

      const timeout = AbortSignal.timeout(60000)
      try {
        await runAgent(request, emit, AbortSignal.any([controller.signal, timeout]))
      } catch (err) {
        let message = 'Agen gagal merespons. Cek koneksi internet atau coba lagi.'
        if (timeout.aborted) {
          message = 'Waktu tunggu habis. Coba lagi.'
        } else if (err instanceof ProxyHttpError && err.status === 429) {
          message = 'Batas pemakaian model tercapai. Coba lagi nanti.'
        }
        emit({ type: 'error', message })
      } finally {
        await new Promise((resolve) => setTimeout(resolve, 25))
        sender.off('destroyed', cancel)
        sender.off('did-start-navigation', cancel)
        active = undefined
        if (quitting) app.quit()
      }
    }
  )
}
