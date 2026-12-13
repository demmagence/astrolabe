import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, FileText, Package, Plus, ShieldCheck } from 'lucide-react'
import type {
  ApprovalQueueRecord,
  ApprovalStatus,
  DatabaseSummary,
  InventoryItemRecord,
  TransactionRecord
} from '@shared/db'
import {
  AVAILABLE_MODELS,
  type AstrolabeAppInfo,
  type AstrolabeModelId,
  type HitlMode
} from '@shared/ipc'
import { AgentPanel } from './AgentPanel'
import { FloatingArtifactPanel } from './components/FloatingArtifactPanel'
import { FloatingSidebar } from './components/FloatingSidebar'
import { HomeWelcome } from './components/HomeWelcome'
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

const FALLBACK_TRANSACTIONS: TransactionRecord[] = [
  {
    id: 'TRX-101',
    txDate: '12 Des',
    description: 'Penjualan QRIS Shift Pagi',
    source: 'QRIS BCA',
    amount: 6850000,
    status: 'matched',
    note: 'Cocok dengan kasir',
    createdAt: ''
  },
  {
    id: 'TRX-102',
    txDate: '12 Des',
    description: 'Penjualan QRIS Shift Sore',
    source: 'QRIS BCA',
    amount: 7420000,
    status: 'matched',
    note: 'Cocok dengan kasir',
    createdAt: ''
  },
  {
    id: 'TRX-103',
    txDate: '12 Des',
    description: 'Settlement QRIS Tertunda (#44)',
    source: 'Mutasi Bank',
    amount: 485000,
    status: 'discrepancy',
    note: 'Belum masuk mutasi H+0',
    createdAt: ''
  },
  {
    id: 'TRX-104',
    txDate: '12 Des',
    description: 'Belanja Es Batu & Cup Darurat',
    source: 'Kas Tunai',
    amount: -120000,
    status: 'discrepancy',
    note: 'Struk belum tercatat',
    createdAt: ''
  },
  {
    id: 'TRX-105',
    txDate: '11 Des',
    description: 'Penjualan Tunai & GoFood',
    source: 'POS Lokal',
    amount: 4180000,
    status: 'matched',
    note: 'Cocok dengan setor tunai',
    createdAt: ''
  }
]

const FALLBACK_INVENTORY: InventoryItemRecord[] = [
  {
    id: 'SKU-01',
    name: 'Biji Kopi Arabika Gayo (1 kg)',
    stock: 3,
    minStock: 10,
    unit: 'kg',
    unitPrice: 185000,
    supplierId: 'SUP-01',
    supplierName: 'PT Roastery Nusantara',
    defaultOrderQty: 12,
    updatedAt: ''
  },
  {
    id: 'SKU-02',
    name: 'Susu UHT Barista (1 L)',
    stock: 8,
    minStock: 24,
    unit: 'karton',
    unitPrice: 21500,
    supplierId: 'SUP-02',
    supplierName: 'CV Dairy Segar',
    defaultOrderQty: 24,
    updatedAt: ''
  },
  {
    id: 'SKU-03',
    name: 'Sirup Gula Aren Cair (1 L)',
    stock: 14,
    minStock: 8,
    unit: 'botol',
    unitPrice: 48000,
    supplierId: 'SUP-03',
    supplierName: 'UD Gula Nusantara',
    defaultOrderQty: 0,
    updatedAt: ''
  },
  {
    id: 'SKU-04',
    name: 'Gelas Cup 12oz (pack 50)',
    stock: 19,
    minStock: 10,
    unit: 'pack',
    unitPrice: 32000,
    supplierId: 'SUP-04',
    supplierName: 'CV Kemasan Prima',
    defaultOrderQty: 0,
    updatedAt: ''
  }
]

const FALLBACK_APPROVALS: ApprovalQueueRecord[] = [
  {
    id: 'APR-01',
    taskId: 'task-reconcile',
    title: 'Rekonsiliasi QRIS Desember',
    actionType: 'reconciliation',
    payload: {
      matchedTotal: 18450000,
      discrepancyIds: ['TRX-103', 'TRX-104'],
      outputDocumentTitle: 'Laporan_Laba_Rugi_Des2026.pdf'
    },
    summary:
      'Sebesar Rp18.450.000 sudah cocok penuh dengan rekap kasir. Ditemukan 2 selisih yang perlu persetujuanmu sebelum jurnal diperbarui dan Laporan Laba Rugi diterbitkan.',
    status: 'pending_approval',
    revisionNote: null,
    createdAt: '',
    resolvedAt: null
  },
  {
    id: 'APR-02',
    taskId: 'task-po',
    title: 'Draf PO Kopi & Susu Barista',
    actionType: 'purchase_order',
    payload: {
      poId: 'PO-01',
      poNumber: 'PO-2026-1213',
      items: [
        { skuId: 'SKU-01', name: 'Biji Kopi Arabika Gayo (1 kg)', unit: 'kg', qty: 12, unitPrice: 185000 },
        { skuId: 'SKU-02', name: 'Susu UHT Barista (1 L)', unit: 'karton', qty: 24, unitPrice: 21500 }
      ]
    },
    summary:
      'Ditemukan 2 bahan baku kritis menjelang akhir pekan. Draf Purchase Order sudah siap di panel kanan—kamu bisa mengubah jumlahnya sebelum menyetujui.',
    status: 'pending_approval',
    revisionNote: null,
    createdAt: '',
    resolvedAt: null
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
  const [model, setModel] = useState<AstrolabeModelId>(AVAILABLE_MODELS[0])

  const [appInfo, setAppInfo] = useState<AstrolabeAppInfo | null>(null)
  const [dbSummary, setDbSummary] = useState<DatabaseSummary | null>(null)
  const [approvals, setApprovals] = useState<ApprovalQueueRecord[]>(FALLBACK_APPROVALS)
  const [transactions, setTransactions] = useState<TransactionRecord[]>(FALLBACK_TRANSACTIONS)
  const [inventory, setInventory] = useState<InventoryItemRecord[]>(FALLBACK_INVENTORY)

  const [selectedApprovalId, setSelectedApprovalId] = useState<string | null>(null)
  const [artifactPanelOpen, setArtifactPanelOpen] = useState(false)
  const [resolvingApproval, setResolvingApproval] = useState(false)
  const [agentBusy, setAgentBusy] = useState(false)

  const [resetVersion, setResetVersion] = useState(0)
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
    if (!bridge) return null
    const [info, summary, currentMode, approvalList, txList, invList] = await Promise.all([
      bridge.getAppInfo(),
      bridge.db.getSummary(),
      bridge.db.mode(),
      bridge.db.listApprovals(),
      bridge.db.listTransactions(),
      bridge.db.listInventory()
    ])
    setAppInfo(info)
    setDbSummary(summary)
    setMode(currentMode)
    setApprovals(approvalList)
    setTransactions(txList)
    setInventory(invList)
    return { approvalList }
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
    }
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
        updateAssistantMessage(targetSessionId, assistantMessageId, (msg) =>
          msg.streaming ? { ...msg, streaming: false } : msg
        )
        streamingTargetRef.current = null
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
        setResetVersion((v) => v + 1)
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
        setResetVersion((v) => v + 1)
      } else {
        setApprovals(FALLBACK_APPROVALS)
        setTransactions(FALLBACK_TRANSACTIONS)
        setInventory(FALLBACK_INVENTORY)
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
        <div className="flex-1 flex items-center justify-center p-6 overflow-hidden">
          <div className="w-full max-w-[680px] max-h-[90vh] overflow-y-auto rounded-2xl bg-floating border border-hairline p-6 shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-composer-inner border border-composer-border flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-brass" />
                </div>
                <div>
                  <h2 className="font-display text-[24px] leading-tight font-normal text-ink-primary">
                    Persetujuan Pemilik
                  </h2>
                  <p className="text-[12.5px] text-teal-light mt-1 font-medium">
                    {pendingApprovalsCount} antrean menunggu ditinjau
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleSelectSection('home')
                  focusComposer()
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brass hover:bg-brass-hover text-[#141210] text-[12.5px] font-medium transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tugas baru</span>
              </button>
            </div>

            <AgentPanel key={resetVersion} onSummary={(db) => setDbSummary(db)} />
          </div>
        </div>
      )
    }

    const sectionMeta: Record<
      Exclude<NavSection, 'home' | 'approvals'>,
      { title: string; subtitle: string; stat: string; icon: typeof ShieldCheck }
    > = {
      bookkeeping: {
        title: 'Pembukuan & Rekonsiliasi QRIS',
        subtitle:
          'Ringkasan catatan kasir lokal dan pencocokan mutasi QRIS untuk Kedai Kopi Pagi.',
        stat: dbSummary
          ? `${dbSummary.transactions} pos transaksi · ${dbSummary.discrepancies} selisih`
          : '5 pos transaksi · 2 selisih',
        icon: BookOpen
      },
      inventory: {
        title: 'Stok Bahan Baku & Purchase Order',
        subtitle:
          'Pemantauan stok minimum SKU dan penyusunan draf Purchase Order ke pemasok.',
        stat: dbSummary
          ? `${dbSummary.inventory} SKU · ${dbSummary.lowStock} bahan menipis · ${dbSummary.purchaseOrders} PO`
          : '4 SKU · 2 bahan menipis · 1 PO',
        icon: Package
      },
      documents: {
        title: 'Arsip Dokumen Lokal',
        subtitle: 'Laporan Laba Rugi dan dokumen Purchase Order yang terbit dari gerbang persetujuan.',
        stat: dbSummary ? `${dbSummary.documents} dokumen tersimpan` : '1 dokumen tersimpan',
        icon: FileText
      }
    }

    const meta = sectionMeta[activeSection]
    const Icon = meta.icon

    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-[540px] rounded-2xl bg-floating border border-hairline p-6 shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-composer-inner border border-composer-border flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5 text-brass" />
            </div>
            <div>
              <h2 className="font-display text-[24px] leading-tight font-normal text-ink-primary">
                {meta.title}
              </h2>
              <p className="text-[12.5px] text-teal-light mt-1 font-medium">{meta.stat}</p>
            </div>
          </div>

          <p className="text-[13px] leading-relaxed text-ink-secondary">{meta.subtitle}</p>

          <div className="pt-2 border-t border-hairline flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                handleSelectSection('home')
                focusComposer()
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brass hover:bg-brass-hover text-[#141210] text-[12.5px] font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tugas baru</span>
            </button>
          </div>
        </div>
      </div>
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
