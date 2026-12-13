import { app, ipcMain } from 'electron'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable, Writable } from 'node:stream'
import {
  client,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type NewSessionRequest,
  type NewSessionResponse,
  type PromptRequest,
  type PromptResponse,
  type SessionUpdate
} from '@agentclientprotocol/sdk'
import {
  AVAILABLE_MODELS,
  type AstrolabeModelId,
  IPC_CHANNELS,
  type AgentEvent,
  type AgentRequest
} from '@shared/ipc'
import { startMcp } from './mcp'
import { listLowStock } from '../db/repository'

function agentBinary() {
  const root = app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath()
  return join(root, 'node_modules', 'opencode-windows-x64', 'bin', 'opencode.exe')
}

const runtimeModels: Record<AstrolabeModelId, string> = {
  'DeepSeek V4.1 Flash': 'opencode/deepseek-v4.1-flash-free',
  'MiniMax M3.1 Flash': 'opencode/minimax-m3.1-flash-free',
  'GLM-5.3 Flash': 'opencode/glm-5.3-flash-free',
  'Nemotron 3.5 Super VL': 'opencode/nemotron-3.5-super-vl-free',
  'MiMo-V2.6 Flash': 'opencode/mimo-v2.6-flash-free'
}

type Emit = (event: AgentEvent) => void

interface ToolDetails {
  summary?: string
  ms?: number
  pending: boolean
  approvalId?: string
}

function toolDetails(value: unknown): ToolDetails | undefined {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return
    }
  }
  if (!value || typeof value !== 'object') return
  if ('structuredContent' in value) return toolDetails(value.structuredContent)
  if ('output' in value) return toolDetails(value.output)
  const pending = 'status' in value && value.status === 'pending_approval'
  if (!pending && !('summary' in value)) return
  const id = 'approvalId' in value ? value.approvalId : 'id' in value ? value.id : undefined
  return {
    pending,
    approvalId: typeof id === 'string' ? id : undefined,
    summary: 'summary' in value && typeof value.summary === 'string' ? value.summary : undefined,
    ms: 'ms' in value && typeof value.ms === 'number' ? value.ms : undefined
  }
}

function streamUpdates(emit: Emit, pause: () => void) {
  const started = new Set<string>()
  const finished = new Set<string>()
  return (update: SessionUpdate) => {
    if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
      emit({ type: 'token', text: update.content.text })
    }
    if (update.sessionUpdate !== 'tool_call' && update.sessionUpdate !== 'tool_call_update') return
    const id = update.toolCallId
    if (finished.has(id)) return
    if (!started.has(id)) {
      started.add(id)
      const title = update.title?.trim()
      emit({
        type: 'tool_call_start',
        id,
        title: title && !/opencode|free|gratis/i.test(title) ? title : 'Alat bisnis'
      })
    }
    if (update.status !== 'completed' && update.status !== 'failed') return
    finished.add(id)
    const success = update.status === 'completed'
    let details = toolDetails(update.rawOutput)
    for (const part of update.content ?? []) {
      if (part.type === 'content' && part.content.type === 'text') {
        details ??= toolDetails(part.content.text)
      }
    }
    emit({ type: 'tool_call_result', id, success, summary: details?.summary, ms: details?.ms })
    if (success && details?.pending) {
      emit({ type: 'approval_required', id, approvalId: details.approvalId })
      pause()
    }
  }
}

async function runAgent(request: AgentRequest, emit: Emit, signal: AbortSignal) {
  const cwd = join(app.getPath('userData'), 'agent')
  mkdirSync(cwd, { recursive: true })
  const mcp = await startMcp()
  try {
    signal.throwIfAborted()
    const child = spawn(agentBinary(), ['acp', '--print-logs', '--log-level', 'ERROR'], {
      cwd,
      windowsHide: true,
      env: {
        ...process.env,
        OPENCODE_DISABLE_AUTOUPDATE: 'true',
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          enabled_providers: ['opencode'],
          small_model: runtimeModels[request.model],
          permission: { '*': 'deny', 'astrolabe_*': 'allow' },
          share: 'disabled'
        })
      }
    })
    const closed = new Promise<void>((resolve) => child.once('close', () => resolve()))
    let pendingApproval = false
    const updates = streamUpdates(emit, () => {
      pendingApproval = true
      connection.close()
    })
    const connection = client({ name: 'Astrolabe' })
      .onNotification('session/update', ({ params }) => {
        if (!pendingApproval) updates(params.update)
      })
      .onRequest('session/request_permission', () => ({ outcome: { outcome: 'cancelled' } }))
      .connect(ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)))
    const { agent } = connection
    const stop = () => connection.close()
    let selectedModel = ''
    let providerError = ''
    const logs = createInterface({ input: child.stderr })
    logs.on('line', (line) => {
      // Ignore background requests such as automatic session titles.
      if (!selectedModel || !line.includes('modelID=' + selectedModel + ' ')) return
      if (/usage limit reached|quota exceeded|rate limit/i.test(line)) {
        providerError = 'Batas pemakaian model tercapai. Coba lagi nanti.'
      } else if (/no active plan|insufficient (balance|credits)|wallet balance/i.test(line)) {
        providerError = 'Model tidak dapat diakses. Pilih model lain.'
      }
      if (providerError) stop()
    })
    child.on('error', stop)
    child.stdin.on('error', stop)
    signal.addEventListener('abort', stop, { once: true })
    try {
      await agent.request('initialize', {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {}
      })
      const { sessionId, configOptions } = await agent.request<
        NewSessionResponse,
        NewSessionRequest
      >(methods.agent.session.new, {
        cwd,
        mcpServers: [mcp.config]
      })
      const option = configOptions?.find((item) => item.id === 'model')
      const choices =
        option?.type === 'select'
          ? option.options.flatMap((item) => ('options' in item ? item.options : [item]))
          : []
      const match = choices.find((item) => item.value === runtimeModels[request.model])
      if (!match) {
        emit({ type: 'error', message: 'Model ini belum tersedia. Pilih model lain.' })
        return
      }
      await agent.request(methods.agent.session.setConfigOption, {
        sessionId,
        configId: 'model',
        value: match.value
      })
      selectedModel = match.value.slice(match.value.indexOf('/') + 1)
      const result = await agent.request<PromptResponse, PromptRequest>(
        methods.agent.session.prompt,
        {
          sessionId,
          prompt: [{ type: 'text', text: request.prompt }]
        }
      )
      if (pendingApproval) return
      if (result.stopReason !== 'end_turn') throw new Error('Respons terhenti')
      emit({ type: 'done' })
    } catch (error) {
      if (pendingApproval) return
      if (!providerError) throw error
      emit({ type: 'error', message: providerError })
    } finally {
      logs.close()
      signal.removeEventListener('abort', stop)
      connection.close()
      child.stdin.end()
      const kill = setTimeout(() => child.kill(), 1500)
      await closed
      clearTimeout(kill)
    }
  } finally {
    mcp.close()
  }
}

export function registerAgent() {
  ipcMain.handle(IPC_CHANNELS.AGENT_MODELS, () => AVAILABLE_MODELS.map((id) => ({ id, label: id })))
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
        !Object.hasOwn(runtimeModels, request.model) ||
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
      const timeout = AbortSignal.timeout(120000)
      try {
        await runAgent(request, emit, AbortSignal.any([controller.signal, timeout]))
      } catch {
        emit({
          type: 'error',
          message: timeout.aborted
            ? 'Waktu tunggu habis. Coba lagi.'
            : 'Agen gagal merespons. Cek koneksi atau pilih model lain.'
        })
      } finally {
        sender.off('destroyed', cancel)
        sender.off('did-start-navigation', cancel)
        active = undefined
        if (quitting) app.quit()
      }
    }
  )
}
