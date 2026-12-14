import { useState } from 'react'
import { ExternalLink, FileSpreadsheet, FileText, FolderOpen, Upload } from 'lucide-react'
import type { DocumentRecord } from '@shared/db'

interface DocumentsPageProps {
  documents: DocumentRecord[]
  loading: boolean
  workspaceName?: string
  onImportCsv: () => Promise<void>
}

export function DocumentsPage({
  documents,
  loading,
  workspaceName = 'Workspace Lokal',
  onImportCsv
}: DocumentsPageProps) {
  const [importing, setImporting] = useState(false)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)

  const handleImportClick = async () => {
    setNotice(null)
    setImporting(true)
    try {
      await onImportCsv()
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memilih file CSV lokal.'
      })
    } finally {
      setImporting(false)
    }
  }

  const handleOpenDocument = async (doc: DocumentRecord) => {
    setNotice(null)
    if (!doc.filePath) {
      setNotice({
        tone: 'info',
        text: `"${doc.title}" belum memiliki berkas PDF di disk. Setujui ekspor PDF dari agen untuk menerbitkan berkas lokal.`
      })
      return
    }

    const filesApi = window.astrolabe?.files
    if (!filesApi) {
      setNotice({
        tone: 'error',
        text: 'Bridge file native tidak tersedia di lingkungan ini.'
      })
      return
    }

    setOpeningId(doc.id)
    try {
      const result = await filesApi.openPath(doc.filePath)
      if (!result.ok) {
        setNotice({
          tone: 'error',
          text: result.error ?? `Gagal membuka "${doc.title}".`
        })
      }
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : `Gagal membuka "${doc.title}".`
      })
    } finally {
      setOpeningId(null)
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
      <div className="w-full max-w-[740px] mx-auto flex flex-col gap-6 pb-8">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-tight font-normal tracking-[-0.015em] text-ink-primary">
              Dokumen Lokal
            </h1>
            <p className="text-[13px] text-ink-secondary mt-1">
              Impor mutasi CSV bank untuk analisis agen serta arsip PDF/CSV hasil ekspor lokal ·{' '}
              {workspaceName}
            </p>
          </div>

          <div className="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-floating border border-hairline text-[12px] text-ink-secondary tabular-nums">
            <FolderOpen className="w-3.5 h-3.5 text-brass shrink-0" />
            <span>{documents.length} arsip lokal</span>
          </div>
        </header>

        {/* Impor CSV / Mutasi Bank */}
        <section
          aria-label="Impor file CSV atau mutasi bank lokal"
          className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_12px_32px_rgba(0,0,0,0.35)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-composer-inner border border-composer-border text-[#6FA6A2] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[19px] leading-snug font-normal text-ink-primary">
                Impor Mutasi CSV / Bank
              </h2>
              <p className="text-[12.5px] leading-relaxed text-ink-secondary mt-0.5">
                Pilih file mutasi QRIS atau rekening koran (`.csv`) dari komputer untuk langsung
                dilampirkan ke komposer dan dianalisis agen secara lokal.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleImportClick()}
            disabled={importing}
            className="shrink-0 self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[13px] font-semibold transition-colors disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>{importing ? 'Membuka dialog...' : 'Impor CSV'}</span>
          </button>
        </section>

        {notice && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-[12.5px] border ${
              notice.tone === 'error'
                ? 'bg-danger/10 border-[#D07A6B]/30 text-[#D07A6B]'
                : 'bg-composer-inner border-composer-border text-ink-secondary'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Arsip Dokumen PDF / CSV */}
        <section aria-label="Arsip dokumen hasil ekspor lokal" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Arsip Laporan &amp; Purchase Order
            </h2>
            <span className="text-[11.5px] text-ink-muted">Tabel: documents</span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline shadow-[0_12px_32px_rgba(0,0,0,0.35)] overflow-hidden">
            {loading && documents.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-ink-muted">
                Memuat daftar dokumen dari SQLite lokal...
              </div>
            ) : documents.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-ink-muted">
                Belum ada dokumen PDF atau CSV yang diterbitkan di arsip lokal.
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {documents.map((doc) => {
                  const isCsv =
                    doc.title.toLowerCase().endsWith('.csv') ||
                    doc.docType.toLowerCase().includes('csv')
                  const Icon = isCsv ? FileSpreadsheet : FileText
                  const isOpening = openingId === doc.id

                  return (
                    <li
                      key={doc.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-composer-inner border border-composer-border text-brass flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>

                        <div className="min-w-0 flex flex-col gap-1">
                          <div className="text-[13.5px] font-medium text-ink-primary truncate">
                            {doc.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-muted tabular-nums">
                            <span className="px-2 py-0.5 rounded-md bg-composer-inner border border-composer-border text-ink-secondary font-medium">
                              {doc.docType}
                            </span>
                            <span>{doc.createdDate}</span>
                            <span>·</span>
                            <span>{doc.sizeLabel}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleOpenDocument(doc)}
                        disabled={isOpening}
                        className="shrink-0 self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-composer-inner hover:bg-active border border-composer-border text-[12.5px] font-medium text-ink-primary hover:text-brass transition-colors disabled:opacity-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isOpening ? 'Membuka...' : 'Buka'}</span>
                      </button>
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
