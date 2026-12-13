import { app, ipcMain } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'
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
  type AgentModel,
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

const zeroCostModel = z.object({
  providerID: z.string().min(1),
  id: z.string().min(1),
  name: z.string().min(1),
  cost: z.object({ input: z.literal(0), output: z.literal(0) })
})

async function readCatalog(): Promise<AgentModel[]> {
  const { stdout } = await promisify(execFile)(agentBinary(), ['models', '--verbose'], {
    windowsHide: true,
    timeout: 20000,
    maxBuffer: 32 * 1024 * 1024
  })
  const models: AgentModel[] = []
  // Each provider/model line precedes a JSON object. Only expose the ID and label to IPC.
  for (const block of stdout.split(/^[^\s{}]+\/[^\s]+\r?$/m).slice(1)) {
    let entry: unknown
    try {
      entry = JSON.parse(block)
    } catch {
      continue
    }
    const parsed = zeroCostModel.safeParse(entry)
    if (!parsed.success) continue
    const { providerID, id, name } = parsed.data
    const label = name.replace(/\s*[(]?free[)]?$/i, '').trim()
    const suffix = providerID === 'opencode' ? '' : ' · ' + providerID
    models.push({ id: providerID + '/' + id, label: label + suffix })
  }
  return models
}

type Emit = (event: AgentEvent) => void

function pendingProposal(value: unknown): { id?: string } | undefined {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return
    }
  }
  if (!value || typeof value !== 'object') return
  if ('status' in value && value.status === 'pending_approval') {
    const id = 'approvalId' in value ? value.approvalId : 'id' in value ? value.id : undefined
    return { id: typeof id === 'string' ? id : undefined }
  }
  if ('structuredContent' in value) return pendingProposal(value.structuredContent)
  if ('output' in value) return pendingProposal(value.output)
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
    emit({ type: 'tool_call_result', id, success })
    if (!success) return
    let proposal = pendingProposal(update.rawOutput)
    for (const part of update.content ?? []) {
      if (part.type === 'content' && part.content.type === 'text') {
        proposal ??= pendingProposal(part.content.text)
      }
    }
    if (proposal) {
      emit({ type: 'approval_required', id, approvalId: proposal.id })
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
          small_model: request.model,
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
        providerError = 'Akses model memerlukan paket aktif atau saldo yang cukup.'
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
      const match = choices.find((item) => item.value === request.model)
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
  let catalog: AgentModel[] = []
  let loading: Promise<AgentModel[]> | undefined
  ipcMain.handle(IPC_CHANNELS.AGENT_MODELS, async () => {
    try {
      loading ??= readCatalog()
      catalog = await loading
      return catalog
    } catch {
      throw new Error('Katalog model gagal dimuat.')
    } finally {
      loading = undefined
    }
  })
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
        !catalog.some((item) => item.id === request?.model) ||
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
              (item) => item.name + ' — ' + item.stock + ' ' + item.unit + ' (minimum ' + item.minStock + ')'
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
