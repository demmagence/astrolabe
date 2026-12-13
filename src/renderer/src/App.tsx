import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, FileText, Package, Plus, ShieldCheck } from 'lucide-react'
import type { DatabaseSummary } from '@shared/db'
import {
  AVAILABLE_MODELS,
  type AstrolabeAppInfo,
  type AstrolabeModelId,
  type HitlMode
} from '@shared/ipc'
import { AgentPanel } from './AgentPanel'
import { FloatingSidebar } from './components/FloatingSidebar'
import { HomeWelcome } from './components/HomeWelcome'
import { LocalInfoModal } from './components/LocalInfoModal'
import { TwoTierComposer } from './components/TwoTierComposer'
import type { ComposerAttachment, NavSection, RecentSession } from './types/shell'

const INITIAL_SESSIONS: RecentSession[] = [
  {
    id: 'task-reconcile',
    title: 'Rekonsiliasi QRIS Desember',
    timestampLabel: '12 Des',
    mode: 'ask',
    model: AVAILABLE_MODELS[0],
    statusLabel: 'Menunggu persetujuan',
    prompt:
      'Cocokkan mutasi QRIS Desember dengan rekap kasir Kedai Kopi Pagi dan siapkan draf laporan Laba Rugi.'
  },
  {
    id: 'task-po',
    title: 'Draf PO Kopi & Susu Barista',
    timestampLabel: '12 Des',
    mode: 'ask',
    model: AVAILABLE_MODELS[1],
    statusLabel: 'Menunggu persetujuan',
    prompt:
      'Periksa stok bahan baku yang menipis menjelang akhir pekan dan susun draf Purchase Order ke pemasok.'
  }
]

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

export default function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [activeSection, setActiveSection] = useState<NavSection>('home')
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [recentSessions, setRecentSessions] = useState<RecentSession[]>(INITIAL_SESSIONS)

  const [prompt, setPrompt] = useState('')
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([])
  const [mode, setMode] = useState<HitlMode>('ask')
  const [model, setModel] = useState<AstrolabeModelId>(AVAILABLE_MODELS[0])

  const [appInfo, setAppInfo] = useState<AstrolabeAppInfo | null>(null)
  const [dbSummary, setDbSummary] = useState<DatabaseSummary | null>(null)
  const [resetVersion, setResetVersion] = useState(0)
  const [resettingDemo, setResettingDemo] = useState(false)
  const [localInfoOpen, setLocalInfoOpen] = useState(false)

  const composerRef = useRef<HTMLTextAreaElement>(null)

  const focusComposer = useCallback(() => {
    setActiveSessionId(null)
    requestAnimationFrame(() => {
      composerRef.current?.focus()
    })
  }, [])

  useEffect(() => {
    let active = true
    const loadWorkspaceState = async () => {
      const bridge = window.astrolabe
      if (!bridge) return
      try {
        const [info, summary, currentMode] = await Promise.all([
          bridge.getAppInfo(),
          bridge.db.getSummary(),
          bridge.db.mode()
        ])
        if (!active) return
        setAppInfo(info)
        setDbSummary(summary)
        setMode(currentMode)
      } catch {
        // Fallback gracefully to local shell state when IPC bridge is unavailable.
      }
    }
    void loadWorkspaceState()
    return () => {
      active = false
    }
  }, [])

  const pendingApprovalsCount = dbSummary?.pendingApprovals ?? 2

  const activeSession = useMemo(
    () => recentSessions.find((session) => session.id === activeSessionId) ?? null,
    [recentSessions, activeSessionId]
  )

  const handleSelectSection = (section: NavSection) => {
    setActiveSection(section)
    if (section === 'home') {
      setActiveSessionId(null)
    }
  }

  const handleSelectSession = (sessionId: string) => {
    setActiveSection('home')
    setActiveSessionId(sessionId)
  }

  const handleChangeMode = (nextMode: HitlMode) => {
    setMode(nextMode)
    void window.astrolabe?.db.mode(nextMode).catch(() => {
      // Keep UI responsive even if IPC call fails.
    })
  }

  const handleAddFiles = (files: FileList) => {
    const nextAttachments: ComposerAttachment[] = Array.from(files).map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      name: file.name,
      sizeLabel: formatFileSize(file.size)
    }))
    setAttachments((prev) => [...prev, ...nextAttachments])
  }

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id))
  }

  const handleSubmitPrompt = () => {
    const trimmed = prompt.trim()
    if (!trimmed && attachments.length === 0) return

    const title =
      trimmed.length > 0
        ? trimmed.length > 42
          ? `${trimmed.slice(0, 42)}...`
          : trimmed
        : `Lampiran ${attachments[0]?.name ?? 'CSV'}`

    const newSession: RecentSession = {
      id: `task-${Date.now()}`,
      title,
      timestampLabel: 'Baru saja',
      mode,
      model,
      prompt: trimmed || 'Analisis lampiran CSV yang dikirim.',
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      statusLabel: mode === 'ask' ? 'Mode Tanya dulu' : 'Mode baca saja'
    }

    setRecentSessions((prev) => [newSession, ...prev])
    setActiveSection('home')
    setActiveSessionId(newSession.id)
    setPrompt('')
    setAttachments([])
  }

  const handleResetDemo = async () => {
    setResettingDemo(true)
    try {
      if (window.astrolabe?.db) {
        const summary = await window.astrolabe.db.resetDemoData()
        setDbSummary(summary)
        setResetVersion((v) => v + 1)
      }
      setRecentSessions(INITIAL_SESSIONS)
      setActiveSessionId(null)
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

      <main className="flex-1 relative z-10 h-full flex flex-col overflow-hidden">
        {activeSection !== 'home' ? (
          renderSectionOverview()
        ) : activeSession ? (
          <div className="flex-1 flex flex-col justify-between min-h-0 px-6 py-6 max-w-[760px] w-full mx-auto">
            <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4 pt-6">
              <div className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_12px_30px_rgba(0,0,0,0.35)] flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-[22px] leading-snug font-normal text-ink-primary">
                    {activeSession.title}
                  </h2>
                  <span className="text-[11.5px] px-2.5 py-0.5 rounded-full bg-composer-inner border border-composer-border text-ink-secondary">
                    {activeSession.mode === 'ask' ? 'Tanya dulu' : 'Mode baca saja'} ·{' '}
                    {activeSession.model}
                  </span>
                </div>

                {activeSession.prompt && (
                  <p className="text-[13.5px] leading-relaxed text-ink-secondary">
                    {activeSession.prompt}
                  </p>
                )}

                {activeSession.attachments && activeSession.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeSession.attachments.map((file) => (
                      <span
                        key={file.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-composer-inner border border-composer-border text-[11.5px] text-ink-secondary"
                      >
                        <span className="text-ink-primary">{file.name}</span>
                        <span className="text-ink-muted">{file.sizeLabel}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 flex justify-center">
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
            />
          </div>
        )}
      </main>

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
