import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  PanelRightOpen,
  ShieldAlert,
  Trash2,
  Wrench,
  X
} from 'lucide-react'
import type { AgentModel } from '@shared/ipc'
import astrolabeLogo from '../assets/astrolabe-logo.png'
import type { RecentSession, ToolCallStep } from '../types/shell'
import { MarkdownMessage } from './MarkdownMessage'

interface TaskThreadViewProps {
  session: RecentSession
  models?: AgentModel[]
  hasArtifact: boolean
  artifactPanelOpen: boolean
  onToggleArtifactPanel: () => void
  onOpenArtifact: (approvalId?: string) => void
  onDeleteSession?: (sessionId: string) => void
}

function ToolCallCard({
  step,
  onOpenArtifact
}: {
  step: ToolCallStep
  onOpenArtifact: (approvalId?: string) => void
}) {
  const isWaitingHitl = step.status === 'waiting_hitl'
  const isRunning = step.status === 'running'
  const isFailed = step.status === 'failed'

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 flex flex-col gap-1.5 transition-colors ${
        isWaitingHitl
          ? 'border-brass bg-brass/[0.06]'
          : isFailed
            ? 'border-danger/40 bg-danger/[0.05]'
            : 'border-composer-border bg-composer-inner/80'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 min-w-0">
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 text-brass animate-spin shrink-0" />
          ) : isWaitingHitl ? (
            <ShieldAlert className="w-3.5 h-3.5 text-brass shrink-0" />
          ) : isFailed ? (
            <AlertCircle className="w-3.5 h-3.5 text-danger shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-light shrink-0" />
          )}

          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-primary truncate">
            <Wrench className="w-3 h-3 text-ink-muted shrink-0" />
            <span className="truncate">{step.title}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isWaitingHitl && (
            <button
              type="button"
              onClick={() => onOpenArtifact(step.approvalId)}
              title="Buka panel tinjauan"
              className="text-[10.5px] font-medium px-2.5 py-0.5 rounded-full bg-brass/15 hover:bg-brass/25 text-brass border border-brass/30 hover:border-brass/50 transition-colors cursor-pointer"
            >
              Menunggu HITL
            </button>
          )}

          {!isWaitingHitl && step.ms !== undefined && (
            <span className="text-[11px] text-ink-muted tabular-nums">{step.ms} ms</span>
          )}

          {!isWaitingHitl && isRunning && (
            <span className="text-[11px] text-brass">Berjalan...</span>
          )}
        </div>
      </div>

      {step.summary && (
        <p className="text-[11.5px] leading-snug text-ink-secondary pl-5">{step.summary}</p>
      )}
    </div>
  )
}

export function TaskThreadView({
  session,
  hasArtifact,
  artifactPanelOpen,
  onToggleArtifactPanel,
  onOpenArtifact,
  onDeleteSession
}: TaskThreadViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const liveMessageIdsRef = useRef<Set<string>>(new Set())
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [confirmDialogVisible, setConfirmDialogVisible] = useState(false)

  useEffect(() => {
    if (!confirmDeleteOpen) {
      setConfirmDialogVisible(false)
      return
    }
    const raf = requestAnimationFrame(() => setConfirmDialogVisible(true))
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setConfirmDeleteOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [confirmDeleteOpen])

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
    requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight
      }
    })
  }, [])

  for (const msg of session.messages) {
    if (msg.role === 'assistant' && msg.streaming) {
      liveMessageIdsRef.current.add(msg.id)
    }
  }

  useEffect(() => {
    scrollToBottom()
  }, [session.id, session.messages, scrollToBottom])

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Compact Task Header */}
      <header className="flex items-center justify-between gap-3 pb-3 border-b border-hairline/70 shrink-0">
        <div className="min-w-0 flex items-center gap-2">
          <h2 className="font-display text-[20px] leading-snug font-normal text-ink-primary truncate">
            {session.title}
          </h2>
        </div>

        {onDeleteSession && (
          <button
            type="button"
            disabled={session.status === 'streaming'}
            onClick={() => setConfirmDeleteOpen(true)}
            title="Hapus ruang chat"
            aria-label="Hapus ruang chat"
            className="w-7 h-7 rounded-lg shrink-0 inline-flex items-center justify-center text-ink-muted hover:text-red-400 hover:bg-white/[0.05] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </header>

      {hasArtifact && (
        <button
          type="button"
          onClick={onToggleArtifactPanel}
          title="Buka panel"
          aria-label="Buka panel"
          aria-hidden={artifactPanelOpen}
          tabIndex={artifactPanelOpen ? -1 : 0}
          className={`fixed top-[27px] right-[27px] z-30 w-7 h-7 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-all duration-300 ${
            artifactPanelOpen
              ? 'opacity-0 scale-90 pointer-events-none'
              : 'opacity-100 scale-100 pointer-events-auto'
          }`}
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      )}

      {/* Scrollable Thread Messages */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto no-scrollbar py-4 flex flex-col gap-5"
      >
        {session.messages.map((message) => {
          if (message.role === 'user') {
            return (
              <div key={message.id} className="flex justify-end">
                <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#231F1B] border border-composer-border px-4 py-3 flex flex-col gap-2 shadow-[0_6px_20px_rgba(0,0,0,0.25)]">
                  <p className="text-[13.5px] leading-relaxed text-ink-primary whitespace-pre-wrap break-words">
                    {message.content}
                  </p>

                  {message.attachments && message.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {message.attachments.map((file) => (
                        <span
                          key={file.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-floating border border-hairline text-[11.5px] text-ink-secondary"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-teal-light shrink-0" />
                          <span className="text-ink-primary truncate max-w-[180px]">
                            {file.name}
                          </span>
                          <span className="text-ink-muted">{file.sizeLabel}</span>
                          {file.truncated && (
                            <span className="text-[10.5px] font-medium text-brass">
                              · Terpotong (&gt;16 KB)
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          }

          return (
            <div key={message.id} className="flex items-start gap-3">
              <img
                src={astrolabeLogo}
                alt="Astrolabe"
                className="w-6 h-6 object-contain shrink-0 mt-0.5"
              />

              <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                {message.toolCalls && message.toolCalls.length > 0 && (
                  <div className="flex flex-col gap-2">
                    {message.toolCalls.map((step) => (
                      <ToolCallCard
                        key={step.id}
                        step={step}
                        onOpenArtifact={onOpenArtifact}
                      />
                    ))}
                  </div>
                )}

                {message.content && (
                  <MarkdownMessage
                    content={message.content}
                    streaming={message.streaming}
                    animateTyping={liveMessageIdsRef.current.has(message.id)}
                    onTypingProgress={scrollToBottom}
                  />
                )}

                {!message.content && message.streaming && (
                  <div className="inline-flex items-center gap-2 text-[12.5px] text-ink-muted">
                    <Loader2 className="w-3.5 h-3.5 text-brass animate-spin" />
                    <span>Menyusun analisis lokal...</span>
                  </div>
                )}

                {message.error && (
                  <div className="rounded-xl bg-danger/10 border border-danger/30 px-3 py-2 text-[12px] text-danger">
                    {message.error}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus ruang chat"
          className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${
            confirmDialogVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            onClick={() => setConfirmDeleteOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <div
            className={`relative z-10 w-full max-w-[380px] rounded-2xl bg-floating border border-hairline p-5 shadow-[0_24px_64px_rgba(0,0,0,0.65)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              confirmDialogVisible ? 'scale-100 translate-y-0' : 'scale-95 translate-y-2'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-medium text-ink-primary">Hapus ruang chat ini?</h3>
                <p className="text-[12.5px] leading-relaxed text-ink-secondary mt-1.5">
                  Percakapan <span className="text-ink-primary font-medium">{session.title}</span>{' '}
                  akan dihapus dari riwayat chat. Data pembukuan, stok, dan dokumen tetap aman.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                aria-label="Tutup dialog konfirmasi"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-white/[0.06] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3.5 py-2 rounded-xl text-[12.5px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false)
                  onDeleteSession?.(session.id)
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/35 text-[12.5px] font-medium text-red-400 hover:bg-red-500/25 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
