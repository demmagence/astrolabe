import { ArrowUpRight, CheckCircle2, Clock, History, Plus, ShieldCheck } from 'lucide-react'
import type { ApprovalActionType, ApprovalQueueRecord, AuditLogRecord } from '@shared/db'

interface ApprovalsPageProps {
  approvals: ApprovalQueueRecord[]
  auditLogs: AuditLogRecord[]
  loading: boolean
  workspaceName?: string
  onReviewApproval: (approval: ApprovalQueueRecord) => void
  onStartNewTask: () => void
}

function getActionLabel(actionType: ApprovalActionType | string): string {
  switch (actionType) {
    case 'reconciliation':
      return 'Rekonsiliasi QRIS'
    case 'purchase_order':
      return 'Draf Purchase Order'
    case 'export_pdf':
      return 'Ekspor Dokumen'
    case 'workspace_initialized':
      return 'Inisialisasi Data'
    default:
      return actionType
  }
}

function getDecisionStyle(decision: string): { label: string; className: string } {
  switch (decision) {
    case 'approved':
      return {
        label: 'Disetujui',
        className: 'bg-teal-slate/35 text-[#6FA6A2] border border-[#6FA6A2]/30'
      }
    case 'revision_requested':
      return {
        label: 'Revisi diminta',
        className: 'bg-brass/15 text-[#D09B48] border border-[#D09B48]/30'
      }
    case 'rejected':
      return {
        label: 'Ditolak',
        className: 'bg-danger/15 text-[#D07A6B] border border-[#D07A6B]/30'
      }
    case 'seeded':
      return {
        label: 'Inisialisasi',
        className: 'bg-composer-inner text-ink-secondary border border-composer-border'
      }
    default:
      return {
        label: decision,
        className: 'bg-composer-inner text-ink-secondary border border-composer-border'
      }
  }
}

function getActorLabel(actor: string): string {
  if (actor === 'owner') return 'Pemilik'
  if (actor === 'system') return 'Sistem'
  return actor
}

function formatTimestamp(raw: string): string {
  if (!raw) return '—'
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return raw
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function ApprovalsPage({
  approvals,
  auditLogs,
  loading,
  workspaceName = 'usaha kamu',
  onReviewApproval,
  onStartNewTask
}: ApprovalsPageProps) {
  const pendingApprovals = approvals.filter((item) => item.status === 'pending_approval')

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
      <div className="w-full max-w-[740px] mx-auto flex flex-col gap-6 pb-8">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-tight font-normal tracking-[-0.015em] text-ink-primary">
              Menunggu Persetujuan
            </h1>
            <p className="text-[13px] text-ink-secondary mt-1">
              Setiap pembaruan jurnal, pengesahan Purchase Order, dan ekspor dokumen memerlukan
              tinjauan pemilik.
            </p>
          </div>

          <div
            className={`shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-medium tabular-nums border ${
              pendingApprovals.length > 0
                ? 'bg-brass/15 text-[#D09B48] border-[#D09B48]/30'
                : 'bg-teal-slate/30 text-[#6FA6A2] border-[#6FA6A2]/25'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              {pendingApprovals.length > 0
                ? `${pendingApprovals.length} menunggu ditinjau`
                : 'Semua telah ditinjau'}
            </span>
          </div>
        </header>

        {/* Antrean Pending Approval */}
        <section aria-label="Antrean persetujuan menunggu" className="flex flex-col gap-3">
          {loading && approvals.length === 0 ? (
            <div className="rounded-2xl bg-floating border border-hairline px-5 py-8 text-center text-[13px] text-ink-muted">
              Memuat antrean persetujuan dari SQLite lokal...
            </div>
          ) : pendingApprovals.length === 0 ? (
            <div className="rounded-2xl bg-floating border border-hairline px-6 py-10 shadow-[0_12px_32px_rgba(0,0,0,0.35)] flex flex-col items-center text-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-teal-slate/30 border border-[#6FA6A2]/25 text-[#6FA6A2] flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="max-w-[440px]">
                <h2 className="font-display text-[20px] font-normal text-ink-primary">
                  Tidak ada draf yang menunggu persetujuan
                </h2>
                <p className="text-[13px] leading-relaxed text-ink-secondary mt-1.5">
                  Seluruh keputusan operasional {workspaceName} sudah ditinjau. Kamu bisa memulai
                  tugas baru kapan saja saat ingin melakukan rekonsiliasi atau memeriksa stok.
                </p>
              </div>
              <button
                type="button"
                onClick={onStartNewTask}
                className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-composer-inner hover:bg-active border border-composer-border text-[12.5px] font-medium text-ink-primary transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-brass" />
                <span>Mulai tugas baru</span>
              </button>
            </div>
          ) : (
            pendingApprovals.map((entry) => (
              <article
                key={entry.id}
                className="rounded-2xl bg-floating border border-hairline hover:border-composer-border p-5 shadow-[0_12px_32px_rgba(0,0,0,0.35)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-composer-inner border border-composer-border text-ink-secondary">
                      {getActionLabel(entry.actionType)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D09B48]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D09B48]" />
                      <span>Menunggu persetujuan</span>
                    </span>
                    {entry.createdAt && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>{formatTimestamp(entry.createdAt)}</span>
                      </span>
                    )}
                  </div>

                  <h2 className="font-display text-[19px] leading-snug font-normal text-ink-primary">
                    {entry.title}
                  </h2>
                  <p className="text-[12.5px] leading-relaxed text-ink-secondary">
                    {entry.summary}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onReviewApproval(entry)}
                  className="shrink-0 self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[13px] font-semibold transition-colors"
                >
                  <span>Tinjau</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </article>
            ))
          )}
        </section>

        {/* Ringkasan Riwayat Keputusan (Audit Logs) */}
        <section aria-label="Riwayat keputusan audit lokal" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2">
              <History className="w-4 h-4 text-ink-muted" />
              <h2 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                Riwayat Keputusan &amp; Jejak Audit
              </h2>
            </div>
            <span className="text-[11.5px] text-ink-muted tabular-nums">
              {auditLogs.length} catatan
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline shadow-[0_12px_32px_rgba(0,0,0,0.3)] overflow-hidden">
            {auditLogs.length === 0 ? (
              <div className="px-5 py-6 text-center text-[12.5px] text-ink-muted">
                Belum ada riwayat keputusan yang tercatat di SQLite lokal.
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {auditLogs.map((log) => {
                  const decisionStyle = getDecisionStyle(log.decision)
                  return (
                    <li
                      key={log.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="min-w-0 flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${decisionStyle.className}`}
                          >
                            {decisionStyle.label}
                          </span>
                          <span className="text-[11.5px] text-ink-secondary font-medium">
                            {getActionLabel(log.actionType)}
                          </span>
                          <span className="text-[11px] text-ink-muted">
                            · {getActorLabel(log.actor)}
                          </span>
                        </div>
                        <p className="text-[12.5px] leading-relaxed text-ink-primary/90 break-words">
                          {log.summary}
                        </p>
                      </div>

                      <span className="text-[11.5px] text-ink-muted tabular-nums whitespace-nowrap shrink-0 sm:pt-0.5">
                        {formatTimestamp(log.createdAt)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
