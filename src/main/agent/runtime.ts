import { randomUUID } from 'node:crypto'
import { app, ipcMain } from 'electron'
import {
  ASTROLABE_AUTO_MODEL_ID,
  DEFAULT_MODELS,
  IPC_CHANNELS,
  type AgentEvent,
  type AgentModel,
  type AgentRequest,
  type AgentTitleRequest
} from '@shared/ipc'
import { approvalMode } from '../db/approval'
import { getBusinessProfile, listLowStock } from '../db/repository'
import { executeLocalTool, LOCAL_TOOL_SCHEMAS, LOCAL_TOOL_TITLES } from './tools'

const PROXY_URL = (
  process.env.ASTROLABE_PROXY_URL || 'https://api-astrolabe.demmagence.biz.id'
).replace(/\/+$/, '')

const AUTO_FALLBACK_CHAIN = [
  'gemini-3.5-flash-lite',
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b'
] as const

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

function buildProxyHeaders(includeJsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Astrolabe-Client': 'astrolabe-desktop',
    'X-Astrolabe-Version': app.getVersion()
  }
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json'
  }
  const clientToken = process.env.ASTROLABE_CLIENT_TOKEN?.trim()
  if (clientToken) {
    headers['X-Astrolabe-Token'] = clientToken
  }
  return headers
}

async function getAvailableModels(): Promise<AgentModel[]> {
  if (cachedModels && cachedModels.length > 0 && Date.now() < cacheExpiresAt) {
    return cachedModels
  }
  try {
    const res = await fetch(`${PROXY_URL}/models`, {
      headers: buildProxyHeaders(false),
      signal: AbortSignal.timeout(8000)
    })
    if (res.ok) {
      const data = (await res.json()) as { models?: AgentModel[] }
      if (Array.isArray(data.models) && data.models.length > 0) {
        const autoEntry = DEFAULT_MODELS[0]
        const merged = data.models.some((m) => m.id === autoEntry.id)
          ? data.models
          : [autoEntry, ...data.models]
        cachedModels = merged
        cacheExpiresAt = Date.now() + MODEL_CACHE_TTL_MS
        return merged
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
      ? 'Mode saat ini adalah MODE BACA SAJA: kamu hanya boleh membaca dan menganalisis data lokal (get_sales_summary, check_low_stock, import_stock_csv untuk analisis, atau reconcile_qris_csv tanpa proposeAdjustment). Jangan mengajukan penulisan data.'
      : 'Mode saat ini adalah TANYA DULU (Human-in-the-Loop): kamu bebas membaca data lokal, dan untuk aksi tulis (import_stock_csv, record_transactions, reconcile_qris_csv dengan proposeAdjustment=true, draft_purchase_order, export_document_pdf) kamu harus memanggil tool terkait.'

  return [
    'Kamu adalah Astrolabe, asisten operasional dan keuangan lokal untuk UMKM Indonesia.',
    ...profileLines,
    'Jawab dengan bahasa Indonesia yang ringkas, jelas, akurat, dan profesional.',
    'Gunakan format Rupiah Indonesia (contoh: Rp18.450.000) saat menyebut nominal.',
    'Jika pengguna menanyakan pembukuan, penjualan, laba rugi, stok bahan baku, rekonsiliasi QRIS/CSV, Purchase Order, atau ekspor PDF, gunakan tool lokal yang tersedia, jangan mengarang angka.',
    'Jangan pernah menggunakan tanda baca em dash (—) dalam jawaban.',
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
  signal: AbortSignal,
  maxAttempts = 2
): Promise<ChatCompletionResponse> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`${PROXY_URL}/chat`, {
      method: 'POST',
      headers: buildProxyHeaders(true),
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
    if (res.ok) {
      return parsed
    }
    const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504
    if (retryable && attempt + 1 < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 900))
      signal.throwIfAborted()
      continue
    }
    throw new ProxyHttpError(res.status, parsed.error || `HTTP ${res.status}`)
  }
  throw new Error('Respons model kosong.')
}

async function callChatProxyWithFallback(
  body: {
    model: string
    messages: ChatMessage[]
    tools?: typeof LOCAL_TOOL_SCHEMAS
    temperature: number
    max_tokens: number
  },
  signal: AbortSignal
): Promise<ChatCompletionResponse> {
  if (body.model !== ASTROLABE_AUTO_MODEL_ID) {
    return callChatProxy(body, signal, 2)
  }

  let lastError: unknown = new Error('Semua model gagal merespons.')
  for (const candidateModel of AUTO_FALLBACK_CHAIN) {
    signal.throwIfAborted()
    try {
      const response = await callChatProxy({ ...body, model: candidateModel }, signal, 1)
      if (!response.choices?.[0]?.message) {
        throw new Error('Respons model kosong.')
      }
      return response
    } catch (err) {
      if (signal.aborted) throw err
      lastError = err
    }
  }
  throw lastError
}

async function runAgent(request: AgentRequest, emit: Emit, signal: AbortSignal): Promise<void> {
  const mode = approvalMode()
  const readOnly = mode === 'read_only'
  const historyMessages: ChatMessage[] = Array.isArray(request.history)
    ? request.history
        .filter(
          (item): item is { role: 'user' | 'assistant'; content: string } =>
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.content === 'string' &&
            item.content.trim().length > 0
        )
        .slice(-12)
        .map((item) => ({ role: item.role, content: item.content }))
    : []

  const messages: ChatMessage[] = [
    { role: 'system', content: buildSystemPrompt(mode) },
    ...historyMessages,
    { role: 'user', content: request.prompt }
  ]

  const completedTools: Array<{ title: string; summary: string; pendingApproval: boolean }> = []
  const maxIterations = 5
  for (let step = 0; step < maxIterations; step++) {
    signal.throwIfAborted()

    let response: ChatCompletionResponse
    try {
      response = await callChatProxyWithFallback(
        {
          model: request.model,
          messages,
          tools: LOCAL_TOOL_SCHEMAS,
          temperature: 0.3,
          max_tokens: 1500
        },
        signal
      )
    } catch (err) {
      if (signal.aborted || completedTools.length === 0) {
        throw err
      }
      const lines = completedTools.map(
        (t) => `- **${t.title}**: ${t.summary}`
      )
      const hasApproval = completedTools.some((t) => t.pendingApproval)
      const fallback = [
        'Tindakan lokal telah selesai dijalankan:',
        ...lines,
        hasApproval ? 'Silakan tinjau hasilnya di panel kanan.' : ''
      ]
        .filter(Boolean)
        .join('\n')
      emit({ type: 'token', text: fallback })
      emit({ type: 'done' })
      return
    }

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

        const pendingApproval = result.structuredContent.status === 'pending_approval'
        completedTools.push({ title, summary, pendingApproval })

        if (pendingApproval) {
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
  ipcMain.handle(
    IPC_CHANNELS.AGENT_TITLE,
    async (_event, request: AgentTitleRequest): Promise<string | null> => {
      if (
        typeof request?.model !== 'string' ||
        !request.model.trim() ||
        typeof request.prompt !== 'string' ||
        !request.prompt.trim()
      ) {
        return null
      }
      try {
        const userSnippet = request.prompt.trim().slice(0, 600)
        const replySnippet =
          typeof request.assistantReply === 'string' && request.assistantReply.trim()
            ? `\nBalasan asisten: ${request.assistantReply.trim().slice(0, 600)}`
            : ''
        const res = await callChatProxyWithFallback(
          {
            model: request.model,
            messages: [
              {
                role: 'system',
                content:
                  'Buat judul singkat 3 sampai 6 kata dalam Bahasa Indonesia yang merangkum topik percakapan ini. Kembalikan hanya teks judulnya tanpa tanda kutip, tanpa markdown, tanpa titik di akhir, dan tanpa em dash.'
              },
              {
                role: 'user',
                content: `Pesan pengguna: ${userSnippet}${replySnippet}`
              }
            ],
            tools: [],
            temperature: 0.2,
            max_tokens: 40
          },
          AbortSignal.timeout(10000)
        )
        const raw = stripThinkBlocks(res.choices?.[0]?.message?.content ?? '')
        const cleaned = raw
          .replace(/^["'`*#-]+|["'`*.]+$/g, '')
          .replace(/\u2014/g, '-')
          .replace(/\s+/g, ' ')
          .trim()
        if (!cleaned) return null
        return cleaned.length > 56 ? `${cleaned.slice(0, 56).trim()}...` : cleaned
      } catch {
        return null
      }
    }
  )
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
                ' - ' +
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
