import { useEffect } from 'react'
import { Database, Lock, ShieldCheck, X } from 'lucide-react'
import type { DatabaseSummary } from '@shared/db'
import type { AstrolabeAppInfo, HitlMode } from '@shared/ipc'

interface LocalInfoModalProps {
  open: boolean
  onClose: () => void
  appInfo: AstrolabeAppInfo | null
  dbSummary: DatabaseSummary | null
  mode: HitlMode
}

export function LocalInfoModal({
  open,
  onClose,
  appInfo,
  dbSummary,
  mode
}: LocalInfoModalProps) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-info-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-[480px] rounded-2xl bg-floating border border-hairline p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="local-info-title"
              className="font-display text-[22px] leading-snug font-normal text-ink-primary"
            >
              Penyimpanan Lokal &amp; Gerbang Persetujuan
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Kendali penuh data keuangan usaha di perangkatmu sendiri
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-xl bg-composer-inner border border-composer-border p-3.5 flex items-start gap-3">
            <Database className="w-4 h-4 text-brass shrink-0 mt-0.5" />
            <div className="text-[12.5px] leading-relaxed text-ink-secondary">
              <div className="font-medium text-ink-primary mb-0.5">
                SQLite Local-First (`kedai-kopi-pagi.sqlite`)
              </div>
              Buku kas, mutasi QRIS, stok bahan baku, dan jejak audit disimpan langsung di komputer
              ini tanpa mengunggah pembukuan ke cloud.
              {dbSummary && (
                <div className="mt-2 pt-2 border-t border-hairline text-[11.5px] text-ink-muted">
                  {dbSummary.transactions} transaksi · {dbSummary.inventory} SKU ·{' '}
                  {dbSummary.pendingApprovals} menunggu persetujuan · {dbSummary.auditLogs} log audit
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-composer-inner border border-composer-border p-3.5 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-teal-light shrink-0 mt-0.5" />
            <div className="text-[12.5px] leading-relaxed text-ink-secondary">
              <div className="font-medium text-ink-primary mb-0.5">
                Gerbang Persetujuan ({mode === 'ask' ? 'Tanya dulu' : 'Mode baca saja'})
              </div>
              {mode === 'ask'
                ? 'Setiap perubahan jurnal, pengesahan Purchase Order, dan penerbitan PDF ditahan di antrean persetujuan hingga kamu menekan Setujui.'
                : 'Mode baca saja aktif: agen hanya menganalisis catatan lokal dan tidak dapat mengajukan perubahan data.'}
            </div>
          </div>

          {appInfo && (
            <div className="flex items-center gap-2 text-[11.5px] text-ink-muted px-1">
              <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              <span className="truncate">
                Astrolabe v{appInfo.version} · {appInfo.platform} ({appInfo.arch})
              </span>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-brass hover:bg-brass-hover text-[#141210] text-[12.5px] font-medium transition-colors"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  )
}
