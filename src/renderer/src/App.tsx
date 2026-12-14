import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ApprovalQueueRecord,
  ApprovalStatus,
  AuditLogRecord,
  DatabaseSummary,
  DocumentRecord,
  InventoryItemRecord,
  PurchaseOrderRecord,
  TransactionRecord
} from '@shared/db'
import {
  AVAILABLE_MODELS,
  DEFAULT_MODELS,
  type AgentModel,
  type AstrolabeAppInfo,
  type AstrolabeModelId,
  type HitlMode
} from '@shared/ipc'
import { ApprovalsPage } from './components/ApprovalsPage'
import { BookkeepingPage } from './components/BookkeepingPage'
import { DocumentsPage } from './components/DocumentsPage'
import { FloatingArtifactPanel } from './components/FloatingArtifactPanel'
import { FloatingSidebar } from './components/FloatingSidebar'
import { HomeWelcome } from './components/HomeWelcome'
import { InventoryPage } from './components/InventoryPage'
import { LocalInfoModal } from './components/LocalInfoModal'
import { TaskThreadView } from './components/TaskThreadView'
import { TwoTierComposer } from './components/TwoTierComposer'
import type {
  ComposerAttachment,
  NavSection,
  RecentSession,
  SessionStatus,
  ThreadMessage
} from './types/shell'

const RECENTS_STORAGE_KEY = 'astrolabe:recent-sessions:v1'
const MAX_CSV_CHARS = 16000

const INITIAL_SESSIONS: RecentSession[] = [
  {
    id: 'task-reconcile',
    approvalId: 'APR-01',
    artifactType: 'reconciliation',
    title: 'Rekonsiliasi QRIS Desember',
    timestampLabel: '12 Des',
    mode: 'ask',
    model: AVAILABLE_MODELS[0],
    status: 'pending_approval',
    statusLabel: 'Menunggu persetujuan',
    messages: [
      {
        id: 'msg-rec-1',
        role: 'user',
        content:
          'Cocokkan mutasi QRIS Desember dengan rekap kasir Kedai Kopi Pagi dan siapkan draf laporan Laba Rugi.',
        attachments: [
          {
            id: 'att-rec-1',
            name: 'mutasi-qris-des2026.csv',
            sizeLabel: '14 KB'
          }
        ],
        createdAt: '12 Des'
      },
      {
        id: 'msg-rec-2',
        role: 'assistant',
        content:
          'Sebesar Rp18.450.000 sudah cocok penuh dengan rekap kasir. Ditemukan 2 pos selisih (Settlement QRIS Tertunda #44 dan Belanja Es Batu & Cup Darurat) yang menunggu persetujuanmu di panel kanan sebelum jurnal diperbarui dan Laporan Laba Rugi diterbitkan.',
        toolCalls: [
          {
            id: 'tc-rec-1',
            title: 'Rekonsiliasi Mutasi QRIS & Kasir',
            status: 'completed',
            ms: 38,
            summary: 'Rp18.450.000 cocok · 2 pos selisih terdeteksi'
          },
          {
            id: 'tc-rec-2',
            title: 'Ajukan Pembaruan Jurnal & Laba Rugi',
            status: 'waiting_hitl',
            approvalId: 'APR-01',
            summary: 'Menunggu persetujuan pemilik di panel kanan'
          }
        ],
        createdAt: '12 Des'
      }
    ]
  },
  {
    id: 'task-po',
    approvalId: 'APR-02',
    artifactType: 'purchase_order',
    title: 'Draf PO Kopi & Susu Barista',
    timestampLabel: '12 Des',
    mode: 'ask',
    model: AVAILABLE_MODELS[1],
    status: 'pending_approval',
    statusLabel: 'Menunggu persetujuan',
    messages: [
      {
        id: 'msg-po-1',
        role: 'user',
        content:
          'Periksa stok bahan baku yang menipis menjelang akhir pekan dan susun draf Purchase Order ke pemasok.',
        createdAt: '12 Des'
      },
      {
        id: 'msg-po-2',
        role: 'assistant',
        content:
          'Ditemukan 2 bahan baku kritis di bawah batas aman: Biji Kopi Arabika Gayo (3 kg) dan Susu UHT Barista (8 karton). Draf Purchase Order sudah siap di panel kanan—kamu bisa menyesuaikan jumlah pesanan sebelum menyetujui.',
        toolCalls: [
          {
            id: 'tc-po-1',
            title: 'Cek Stok Bahan Baku Lokal',
            status: 'completed',
            ms: 21,
            summary: '2 dari 4 SKU berada di bawah batas stok minimum'
          },
          {
            id: 'tc-po-2',
            title: 'Susun Draf Purchase Order',
            status: 'waiting_hitl',
            approvalId: 'APR-02',
            summary: 'Menunggu persetujuan pemilik di panel kanan'
          }
        ],
        createdAt: '12 Des'
      }
    ]
  }
]

function loadStoredSessions(): RecentSession[] {
  try {
    const raw = window.localStorage.getItem(RECENTS_STORAGE_KEY)
    if (!raw) return INITIAL_SESSIONS
    const parsed = JSON.parse(raw) as RecentSession[]
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_SESSIONS
    return parsed.map((session) => ({
      ...session,
      status: session.status === 'streaming' ? 'completed' : (session.status ?? 'completed'),
      messages: Array.isArray(session.messages)
        ? session.messages.map((msg) => ({ ...msg, streaming: false }))
        : []
    }))
  } catch {
    return INITIAL_SESSIONS
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

function decisionStatusLabel(decision: Exclude<ApprovalStatus, 'pending_approval'>): string {
  switch (decision) {
    case 'approved':
      return 'Disetujui'
    case 'revision_requested':
      return 'Revisi diminta'
    case 'rejected':
      return 'Ditolak'
  }
}

function buildAgentPrompt(text: string, files: ComposerAttachment[]): string {
  const base = text.trim() || 'Analisis lampiran CSV yang dikirim.'
  if (files.length === 0) return base

  const csvBlocks = files
    .map((file) => {
      const body = file.content ? file.content.slice(0, MAX_CSV_CHARS) : '(isi tidak tersedia)'
      return `Lampiran CSV (${file.name}):\n${body}`
    })
    .join('\n\n')

  return `${base}\n\n${csvBlocks}`.slice(0, 15800)
}

export default function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [activeSection, setActiveSection] = useState<NavSection>('home')
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [recentSessions, setRecentSessions] = useState<RecentSession[]>(loadStoredSessions)

  const [prompt, setPrompt] = useState('')
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([])
  const [mode, setMode] = useState<HitlMode>('ask')
  const [availableModels, setAvailableModels] = useState<AgentModel[]>(DEFAULT_MODELS)
  const [model, setModel] = useState<AstrolabeModelId>(AVAILABLE_MODELS[0])

  const [appInfo, setAppInfo] = useState<AstrolabeAppInfo | null>(null)
  const [dbSummary, setDbSummary] = useState<DatabaseSummary | null>(null)
  const [approvals, setApprovals] = useState<ApprovalQueueRecord[]>([])
  const [transactions, setTransactions] = useState<TransactionRecord[]>([])
  const [inventory, setInventory] = useState<InventoryItemRecord[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>([])
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([])
  const [workspaceLoading, setWorkspaceLoading] = useState(true)

  const [selectedApprovalId, setSelectedApprovalId] = useState<string | null>(null)
  const [artifactPanelOpen, setArtifactPanelOpen] = useState(false)
  const [resolvingApproval, setResolvingApproval] = useState(false)
  const [agentBusy, setAgentBusy] = useState(false)

  const [resettingDemo, setResettingDemo] = useState(false)
  const [localInfoOpen, setLocalInfoOpen] = useState(false)

  const composerRef = useRef<HTMLTextAreaElement>(null)
  const streamingTargetRef = useRef<{ sessionId: string; assistantMessageId: string } | null>(null)

  useEffect(() => {
    try {
      const serializable = recentSessions.map((session) => ({
        ...session,
        messages: session.messages.map((msg) => ({
          ...msg,
          attachments: msg.attachments?.map(({ id, name, sizeLabel }) => ({
            id,
            name,
            sizeLabel
          }))
        }))
      }))
      window.localStorage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(serializable))
    } catch {
      // Ignore storage quota or serialization errors.
    }
  }, [recentSessions])

  const focusComposer = useCallback(() => {
    setActiveSessionId(null)
    setArtifactPanelOpen(false)
    requestAnimationFrame(() => {
      composerRef.current?.focus()
    })
  }, [])

  const loadWorkspaceData = useCallback(async () => {
    const bridge = window.astrolabe
    if (!bridge) {
      setWorkspaceLoading(false)
      return null
    }
    try {
      const [info, summary, currentMode, approvalList, txList, invList, poList, docList, auditList] =
        await Promise.all([
          bridge.getAppInfo(),
          bridge.db.getSummary(),
          bridge.db.mode(),
          bridge.db.listApprovals(),
          bridge.db.listTransactions(),
          bridge.db.listInventory(),
          bridge.db.listPurchaseOrders(),
          bridge.db.listDocuments(),
          bridge.db.listAuditLogs(30)
        ])
      setAppInfo(info)
      setDbSummary(summary)
      setMode(currentMode)
      setApprovals(approvalList)
      setTransactions(txList)
      setInventory(invList)
      setPurchaseOrders(poList)
      setDocuments(docList)
      setAuditLogs(auditList)
      return { approvalList }
    } finally {
      setWorkspaceLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const init = async () => {
      try {
        if (!active) return
        await loadWorkspaceData()
      } catch {
        // Fallback gracefully to local shell state when IPC bridge is unavailable.
      }
      const agentApi = window.astrolabe?.agent
      if (agentApi) {
        try {
          const models = await agentApi.listModels()
          if (active && Array.isArray(models) && models.length > 0) {
            setAvailableModels(models)
            setModel((current) => {
              const found = models.find((m) => m.id === current || m.label === current)
              return found ? found.id : models[0].id
            })
          }
        } catch {
          // Keep default models when model discovery fails.
        }
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [loadWorkspaceData])

  const updateAssistantMessage = useCallback(
    (
      sessionId: string,
      messageId: string,
      updater: (msg: ThreadMessage) => ThreadMessage,
      sessionStatusPatch?: { status?: SessionStatus; statusLabel?: string; approvalId?: string }
    ) => {
      setRecentSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session
          return {
            ...session,
            ...(sessionStatusPatch ?? {}),
            messages: session.messages.map((msg) => (msg.id === messageId ? updater(msg) : msg))
          }
        })
      )
    },
    []
  )

  useEffect(() => {
    const agentApi = window.astrolabe?.agent
    if (!agentApi) return

    const unsubscribe = agentApi.subscribe((event) => {
      const target = streamingTargetRef.current
      if (!target) return

      switch (event.type) {
        case 'token':
          updateAssistantMessage(target.sessionId, target.assistantMessageId, (msg) => ({
            ...msg,
            content: msg.content + event.text
          }))
          break

        case 'tool_call_start':
          updateAssistantMessage(target.sessionId, target.assistantMessageId, (msg) => {
            const existing = msg.toolCalls ?? []
            if (existing.some((step) => step.id === event.id)) return msg
            return {
              ...msg,
              toolCalls: [
                ...existing,
                { id: event.id, title: event.title, status: 'running' }
              ]
            }
          })
          break

        case 'tool_call_result':
          updateAssistantMessage(target.sessionId, target.assistantMessageId, (msg) => ({
            ...msg,
            toolCalls: (msg.toolCalls ?? []).map((step) =>
              step.id === event.id
                ? {
                    ...step,
                    status: step.status === 'waiting_hitl'
                      ? 'waiting_hitl'
                      : event.success
                        ? 'completed'
                        : 'failed',
                    ms: event.ms,
                    summary: event.summary ?? step.summary
                  }
                : step
            )
          }))
          break

        case 'approval_required':
          updateAssistantMessage(
            target.sessionId,
            target.assistantMessageId,
            (msg) => ({
              ...msg,
              toolCalls: (msg.toolCalls ?? []).map((step) =>
                step.id === event.id
                  ? {
                      ...step,
                      status: 'waiting_hitl',
                      approvalId: event.approvalId
                    }
                  : step
              )
            }),
            {
              status: 'pending_approval',
              statusLabel: 'Menunggu persetujuan',
              approvalId: event.approvalId
            }
          )
          void loadWorkspaceData().then((res) => {
            const list = res?.approvalList ?? []
            const targetId =
              event.approvalId ??
              list.find((item) => item.status === 'pending_approval')?.id ??
              null
            if (targetId) {
              setSelectedApprovalId(targetId)
              setArtifactPanelOpen(true)
            }
          })
          break

        case 'error':
          updateAssistantMessage(
            target.sessionId,
            target.assistantMessageId,
            (msg) => ({
              ...msg,
              streaming: false,
              error: event.message,
              content: event.localStock
                ? `${msg.content ? msg.content + '\n\n' : ''}Stok menipis dari data lokal:\n${event.localStock}`
                : msg.content
            }),
            { status: 'completed', statusLabel: 'Perlu perhatian' }
          )
          break

        case 'done':
          setRecentSessions((prev) =>
            prev.map((session) => {
              if (session.id !== target.sessionId) return session
              const nextStatus: SessionStatus =
                session.status === 'streaming' ? 'completed' : session.status
              const nextLabel =
                session.status === 'streaming' ? 'Selesai' : session.statusLabel
              return {
                ...session,
                status: nextStatus,
                statusLabel: nextLabel,
                messages: session.messages.map((msg) => {
                  if (msg.id !== target.assistantMessageId) return msg
                  const hasTools = (msg.toolCalls?.length ?? 0) > 0
                  return {
                    ...msg,
                    streaming: false,
                    content: msg.content || (hasTools ? '' : 'Permintaan selesai.')
                  }
                })
              }
            })
          )
          break
      }
    })

    return unsubscribe
  }, [loadWorkspaceData, updateAssistantMessage])

  const pendingApprovalsCount =
    dbSummary?.pendingApprovals ??
    approvals.filter((entry) => entry.status === 'pending_approval').length

  const activeSession = useMemo(
    () => recentSessions.find((session) => session.id === activeSessionId) ?? null,
    [recentSessions, activeSessionId]
  )

  const activeApproval = useMemo(() => {
    if (selectedApprovalId) {
      return approvals.find((item) => item.id === selectedApprovalId) ?? null
    }
    if (activeSession) {
      return (
        approvals.find(
          (item) => item.taskId === activeSession.id || item.id === activeSession.approvalId
        ) ?? null
      )
    }
    return null
  }, [approvals, selectedApprovalId, activeSession])

  const handleSelectSection = (section: NavSection) => {
    setActiveSection(section)
    if (section === 'home') {
      setActiveSessionId(null)
      setArtifactPanelOpen(false)
    } else {
      void loadWorkspaceData().catch(() => {
        // Keep current workspace state if IPC reload fails.
      })
    }
  }

  const handleReviewApproval = (approval: ApprovalQueueRecord) => {
    const existingSession = recentSessions.find(
      (session) => session.id === approval.taskId || session.approvalId === approval.id
    )

    let targetSessionId = existingSession?.id
    if (!targetSessionId) {
      targetSessionId = approval.taskId || `task-${approval.id.toLowerCase()}`
      const newSession: RecentSession = {
        id: targetSessionId,
        approvalId: approval.id,
        artifactType: approval.actionType,
        title: approval.title,
        timestampLabel: 'Baru saja',
        mode,
        model,
        status: approval.status === 'pending_approval' ? 'pending_approval' : approval.status,
        statusLabel:
          approval.status === 'pending_approval'
            ? 'Menunggu persetujuan'
            : decisionStatusLabel(approval.status),
        messages: [
          {
            id: `msg-apr-${approval.id}`,
            role: 'assistant',
            content: approval.summary,
            toolCalls: [
              {
                id: `tc-apr-${approval.id}`,
                title: approval.title,
                status: approval.status === 'pending_approval' ? 'waiting_hitl' : 'completed',
                approvalId: approval.id,
                summary:
                  approval.status === 'pending_approval'
                    ? 'Menunggu persetujuan pemilik di panel kanan'
                    : decisionStatusLabel(approval.status)
              }
            ],
            createdAt: 'Baru saja'
          }
        ]
      }
      setRecentSessions((prev) => [newSession, ...prev])
    }

    setActiveSection('home')
    setActiveSessionId(targetSessionId)
    setSelectedApprovalId(approval.id)
    setArtifactPanelOpen(true)
  }

  const handleReviewDiscrepancy = (tx: TransactionRecord) => {
    const pendingReconcile = approvals.find((item) => {
      if (item.actionType !== 'reconciliation' || item.status !== 'pending_approval') return false
      const ids = Array.isArray(item.payload?.discrepancyIds) ? item.payload.discrepancyIds : []
      return ids.includes(tx.id)
    })
    const fallbackReconcile =
      pendingReconcile ??
      approvals.find(
        (item) => item.actionType === 'reconciliation' && item.status === 'pending_approval'
      )

    if (fallbackReconcile) {
      handleReviewApproval(fallbackReconcile)
      return
    }

    setActiveSection('home')
    setActiveSessionId(null)
    setArtifactPanelOpen(false)
    setPrompt(`Tinjau dan rekonsiliasi transaksi selisih "${tx.description}" (${tx.id}).`)
    requestAnimationFrame(() => {
      composerRef.current?.focus()
    })
  }

  const handleDraftPoWithAgent = (items: InventoryItemRecord[]) => {
    const skuList = items
      .map((item) => `${item.name} (stok ${item.stock}/${item.minStock} ${item.unit})`)
      .join(', ')
    const draftPrompt = `Periksa stok bahan baku yang menipis (${skuList}) dan susun draf Purchase Order ke pemasok terkait.`

    if (agentBusy) {
      setActiveSection('home')
      setActiveSessionId(null)
      setArtifactPanelOpen(false)
      setPrompt(draftPrompt)
      requestAnimationFrame(() => {
        composerRef.current?.focus()
      })
      return
    }

    const title =
      items.length === 1 ? `Draf PO ${items[0].name.slice(0, 32)}` : 'Draf PO Stok Menipis'
    const newSessionId = `task-${Date.now()}`
    const newSession: RecentSession = {
      id: newSessionId,
      title,
      timestampLabel: 'Baru saja',
      mode,
      model,
      status: 'streaming',
      statusLabel: 'Memproses...',
      messages: []
    }

    setRecentSessions((prev) => [newSession, ...prev])
    setActiveSection('home')
    setActiveSessionId(newSessionId)
    setSelectedApprovalId(null)
    setArtifactPanelOpen(false)
    void dispatchAgentTurn(newSessionId, draftPrompt, [], model)
  }

  const handleImportCsvFromDocuments = async () => {
    const filesApi = window.astrolabe?.files
    if (!filesApi) {
      throw new Error('Dialog file native Electron tidak tersedia di lingkungan ini.')
    }
    const picked = await filesApi.pickCsv()
    if (!picked) return

    const attachment: ComposerAttachment = {
      id: `${Date.now()}-${picked.name}`,
      name: picked.name,
      sizeLabel: picked.sizeLabel,
      content: picked.content
    }

    setAttachments((prev) => [...prev, attachment])
    setPrompt((prev) =>
      prev.trim()
        ? prev
        : `Cocokkan mutasi dari ${picked.name} dengan catatan kasir lokal Kedai Kopi Pagi dan laporkan jika ada selisih.`
    )
    setActiveSection('home')
    setActiveSessionId(null)
    setArtifactPanelOpen(false)
    requestAnimationFrame(() => {
      composerRef.current?.focus()
    })
  }

  const handleSelectSession = (sessionId: string) => {
    const session = recentSessions.find((item) => item.id === sessionId)
    setActiveSection('home')
    setActiveSessionId(sessionId)

    const matchedApproval = approvals.find(
      (item) => item.taskId === sessionId || (session?.approvalId && item.id === session.approvalId)
    )
    if (matchedApproval) {
      setSelectedApprovalId(matchedApproval.id)
      setArtifactPanelOpen(true)
    } else {
      setSelectedApprovalId(null)
      setArtifactPanelOpen(false)
    }
  }

  const handleOpenArtifact = (approvalId?: string) => {
    const targetId = approvalId ?? activeApproval?.id ?? null
    if (targetId) {
      setSelectedApprovalId(targetId)
      setArtifactPanelOpen(true)
    }
  }

  const handleChangeMode = (nextMode: HitlMode) => {
    setMode(nextMode)
    void window.astrolabe?.db.mode(nextMode).catch(() => {
      // Keep UI responsive even if IPC call fails.
    })
  }

  const handleAddFiles = async (files: FileList) => {
    const fileArray = Array.from(files)
    const nextAttachments: ComposerAttachment[] = await Promise.all(
      fileArray.map(async (file, index) => {
        let content: string | undefined
        try {
          content = (await file.text()).slice(0, MAX_CSV_CHARS)
        } catch {
          content = undefined
        }
        return {
          id: `${Date.now()}-${index}-${file.name}`,
          name: file.name,
          sizeLabel: formatFileSize(file.size),
          content
        }
      })
    )
    setAttachments((prev) => [...prev, ...nextAttachments])
  }

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id))
  }

  const dispatchAgentTurn = useCallback(
    async (
      targetSessionId: string,
      userText: string,
      attachedFiles: ComposerAttachment[],
      selectedModel: AstrolabeModelId
    ) => {
      const now = Date.now()
      const userMessage: ThreadMessage = {
        id: `msg-u-${now}`,
        role: 'user',
        content: userText || 'Analisis lampiran CSV yang dikirim.',
        attachments: attachedFiles.length > 0 ? [...attachedFiles] : undefined,
        createdAt: 'Baru saja'
      }
      const assistantMessageId = `msg-a-${now + 1}`
      const assistantPlaceholder: ThreadMessage = {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        toolCalls: [],
        streaming: true,
        createdAt: 'Baru saja'
      }

      setRecentSessions((prev) =>
        prev.map((session) =>
          session.id === targetSessionId
            ? {
                ...session,
                status: 'streaming',
                statusLabel: 'Memproses...',
                timestampLabel: 'Baru saja',
                messages: [...session.messages, userMessage, assistantPlaceholder]
              }
            : session
        )
      )

      streamingTargetRef.current = { sessionId: targetSessionId, assistantMessageId }
      setAgentBusy(true)

      const agentApi = window.astrolabe?.agent
      if (!agentApi) {
        updateAssistantMessage(
          targetSessionId,
          assistantMessageId,
          (msg) => ({
            ...msg,
            streaming: false,
            content:
              'Bridge agen lokal belum terhubung di pratinjau browser ini. Jalankan melalui aplikasi desktop Astrolabe untuk memproses instruksi dengan model dan SQLite lokal.'
          }),
          { status: 'completed', statusLabel: 'Selesai' }
        )
        streamingTargetRef.current = null
        setAgentBusy(false)
        return
      }

      try {
        const fullPrompt = buildAgentPrompt(userText, attachedFiles)
        await agentApi.prompt({ model: selectedModel, prompt: fullPrompt })
      } catch (err) {
        updateAssistantMessage(
          targetSessionId,
          assistantMessageId,
          (msg) => ({
            ...msg,
            streaming: false,
            error: err instanceof Error ? err.message : 'Gagal menghubungi agen lokal.'
          }),
          { status: 'completed', statusLabel: 'Gagal' }
        )
      } finally {
        setTimeout(() => {
          if (streamingTargetRef.current?.assistantMessageId === assistantMessageId) {
            streamingTargetRef.current = null
          }
          setRecentSessions((prev) =>
            prev.map((session) => {
              if (session.id !== targetSessionId) return session
              return {
                ...session,
                status: session.status === 'streaming' ? 'completed' : session.status,
                statusLabel: session.status === 'streaming' ? 'Selesai' : session.statusLabel,
                messages: session.messages.map((msg) =>
                  msg.id === assistantMessageId && msg.streaming
                    ? { ...msg, streaming: false }
                    : msg
                )
              }
            })
          )
        }, 150)
        setAgentBusy(false)
        void loadWorkspaceData()
      }
    },
    [loadWorkspaceData, updateAssistantMessage]
  )

  const handleSubmitPrompt = () => {
    if (agentBusy) return
    const trimmed = prompt.trim()
    if (!trimmed && attachments.length === 0) return

    const currentAttachments = [...attachments]
    setPrompt('')
    setAttachments([])

    if (activeSessionId) {
      void dispatchAgentTurn(activeSessionId, trimmed, currentAttachments, model)
      return
    }

    const title =
      trimmed.length > 0
        ? trimmed.length > 42
          ? `${trimmed.slice(0, 42)}...`
          : trimmed
        : `Lampiran ${currentAttachments[0]?.name ?? 'CSV'}`

    const newSessionId = `task-${Date.now()}`
    const newSession: RecentSession = {
      id: newSessionId,
      title,
      timestampLabel: 'Baru saja',
      mode,
      model,
      status: 'streaming',
      statusLabel: 'Memproses...',
      messages: []
    }

    setRecentSessions((prev) => [newSession, ...prev])
    setActiveSection('home')
    setActiveSessionId(newSessionId)
    setSelectedApprovalId(null)
    setArtifactPanelOpen(false)

    void dispatchAgentTurn(newSessionId, trimmed, currentAttachments, model)
  }

  const handleResolveApproval = async (
    id: string,
    decision: Exclude<ApprovalStatus, 'pending_approval'>,
    revisionNote?: string | null,
    quantities?: Record<string, number>
  ) => {
    setResolvingApproval(true)
    try {
      let resolved: ApprovalQueueRecord | null = null
      if (window.astrolabe?.db) {
        resolved = await window.astrolabe.db.resolveApproval(id, decision, revisionNote, quantities)
        await loadWorkspaceData()
      } else {
        setApprovals((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  status: decision,
                  revisionNote: revisionNote ?? null,
                  resolvedAt: 'Baru saja'
                }
              : item
          )
        )
      }

      const targetApproval = resolved ?? approvals.find((a) => a.id === id) ?? null
      const targetTaskId = targetApproval?.taskId
      const statusText = decisionStatusLabel(decision)

      setRecentSessions((prev) =>
        prev.map((session) => {
          if (session.id !== targetTaskId && session.approvalId !== id) return session
          return {
            ...session,
            status: decision,
            statusLabel: statusText,
            messages: session.messages.map((msg) => ({
              ...msg,
              toolCalls: msg.toolCalls?.map((step) =>
                step.status === 'waiting_hitl' || step.approvalId === id
                  ? {
                      ...step,
                      status: decision === 'approved' ? 'completed' : 'failed',
                      summary: `${statusText}${revisionNote ? `: ${revisionNote}` : ''}`
                    }
                  : step
              )
            }))
          }
        })
      )

      if (
        decision === 'revision_requested' &&
        revisionNote &&
        targetApproval &&
        activeSessionId &&
        window.astrolabe?.agent
      ) {
        const revisePrompt = `Revisi draf ${targetApproval.title} sesuai catatan pemilik: ${revisionNote}\nData draf: ${JSON.stringify(targetApproval.payload).slice(0, 13000)}`
        void dispatchAgentTurn(activeSessionId, revisePrompt, [], model)
      }
    } finally {
      setResolvingApproval(false)
    }
  }

  const handleResetDemo = async () => {
    setResettingDemo(true)
    try {
      if (window.astrolabe?.db) {
        await window.astrolabe.db.resetDemoData()
        await loadWorkspaceData()
      } else {
        setApprovals([])
        setTransactions([])
        setInventory([])
        setPurchaseOrders([])
        setDocuments([])
        setAuditLogs([])
      }
      try {
        window.localStorage.removeItem(RECENTS_STORAGE_KEY)
      } catch {
        // Ignore storage errors.
      }
      setRecentSessions(INITIAL_SESSIONS)
      setActiveSessionId(null)
      setSelectedApprovalId(null)
      setArtifactPanelOpen(false)
      setActiveSection('home')
    } catch {
      // Keep shell responsive even if reset call fails.
    } finally {
      setResettingDemo(false)
    }
  }

  const renderSectionOverview = () => {
    if (activeSection === 'home') return null

    if (activeSection === 'approvals') {
      return (
        <ApprovalsPage
          approvals={approvals}
          auditLogs={auditLogs}
          loading={workspaceLoading}
          onReviewApproval={handleReviewApproval}
          onStartNewTask={() => {
            handleSelectSection('home')
            focusComposer()
          }}
        />
      )
    }

    if (activeSection === 'bookkeeping') {
      return (
        <BookkeepingPage
          transactions={transactions}
          loading={workspaceLoading}
          onReviewDiscrepancy={handleReviewDiscrepancy}
        />
      )
    }

    if (activeSection === 'inventory') {
      return (
        <InventoryPage
          inventory={inventory}
          purchaseOrders={purchaseOrders}
          approvals={approvals}
          loading={workspaceLoading}
          onDraftPoWithAgent={handleDraftPoWithAgent}
          onReviewApproval={handleReviewApproval}
        />
      )
    }

    return (
      <DocumentsPage
        documents={documents}
        loading={workspaceLoading}
        onImportCsv={handleImportCsvFromDocuments}
      />
    )
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden flex bg-canvas text-ink-primary">
      <div className="canvas-dots" />

      <FloatingSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onFocusComposer={focusComposer}
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        pendingApprovalsCount={pendingApprovalsCount}
        recentSessions={recentSessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onResetDemo={handleResetDemo}
        resettingDemo={resettingDemo}
      />

      <main className="flex-1 min-w-0 relative z-10 h-full flex flex-col overflow-hidden">
        {activeSection !== 'home' ? (
          renderSectionOverview()
        ) : activeSession ? (
          <div className="flex-1 flex flex-col justify-between min-h-0 px-6 py-5 max-w-[760px] w-full mx-auto">
            <TaskThreadView
              session={activeSession}
              models={availableModels}
              hasArtifact={Boolean(activeApproval)}
              artifactPanelOpen={artifactPanelOpen}
              onToggleArtifactPanel={() => setArtifactPanelOpen((prev) => !prev)}
              onOpenArtifact={handleOpenArtifact}
            />

            <div className="pt-3 flex justify-center shrink-0">
              <TwoTierComposer
                textareaRef={composerRef}
                value={prompt}
                onChange={setPrompt}
                attachments={attachments}
                onAddFiles={handleAddFiles}
                onRemoveAttachment={handleRemoveAttachment}
                mode={mode}
                onChangeMode={handleChangeMode}
                models={availableModels}
                model={model}
                onChangeModel={setModel}
                onSubmit={handleSubmitPrompt}
                busy={agentBusy}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8">
            <HomeWelcome onOpenLocalInfo={() => setLocalInfoOpen(true)} />
            <TwoTierComposer
              textareaRef={composerRef}
              value={prompt}
              onChange={setPrompt}
              attachments={attachments}
              onAddFiles={handleAddFiles}
              onRemoveAttachment={handleRemoveAttachment}
              mode={mode}
              onChangeMode={handleChangeMode}
              models={availableModels}
              model={model}
              onChangeModel={setModel}
              onSubmit={handleSubmitPrompt}
              busy={agentBusy}
            />
          </div>
        )}
      </main>

      <FloatingArtifactPanel
        open={activeSection === 'home' && artifactPanelOpen}
        approval={activeApproval}
        transactions={transactions}
        inventory={inventory}
        mode={mode}
        resolving={resolvingApproval}
        onClose={() => setArtifactPanelOpen(false)}
        onResolve={handleResolveApproval}
      />

      <LocalInfoModal
        open={localInfoOpen}
        onClose={() => setLocalInfoOpen(false)}
        appInfo={appInfo}
        dbSummary={dbSummary}
        mode={mode}
      />
    </div>
  )
}
