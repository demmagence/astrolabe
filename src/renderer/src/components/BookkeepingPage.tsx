import { AlertCircle, CheckCircle2, Wallet } from 'lucide-react'
import type { TransactionRecord } from '@shared/db'

interface BookkeepingPageProps {
  transactions: TransactionRecord[]
  loading: boolean
  workspaceName?: string
  onReviewDiscrepancy: (tx: TransactionRecord) => void
}

function formatRupiah(amount: number, showPlus = false): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString('id-ID')
  if (amount < 0) return `-Rp${abs}`
  if (showPlus && amount > 0) return `+Rp${abs}`
  return `Rp${abs}`
}

export function BookkeepingPage({
  transactions,
  loading,
  workspaceName = 'Workspace Lokal',
  onReviewDiscrepancy
}: BookkeepingPageProps) {
  const netBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0)
  const matchedRows = transactions.filter((tx) => tx.status === 'matched')
  const matchedTotal = matchedRows.reduce((sum, tx) => sum + tx.amount, 0)
  const discrepancyRows = transactions.filter((tx) => tx.status === 'discrepancy')
  const discrepancyNet = discrepancyRows.reduce((sum, tx) => sum + tx.amount, 0)

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
      <div className="w-full max-w-[740px] mx-auto flex flex-col gap-6 pb-8">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-tight font-normal tracking-[-0.015em] text-ink-primary">
              Pembukuan &amp; QRIS
            </h1>
            <p className="text-[13px] text-ink-secondary mt-1">
              Ringkasan kas lokal dan pencocokan mutasi QRIS · {workspaceName}
            </p>
          </div>

          <div className="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-floating border border-hairline text-[12px] text-ink-secondary tabular-nums">
            <Wallet className="w-3.5 h-3.5 text-brass shrink-0" />
            <span>{transactions.length} transaksi lokal</span>
          </div>
        </header>

        {/* Ringkasan Saldo / Kas QRIS Lokal */}
        <section
          aria-label="Ringkasan saldo kas dan QRIS lokal"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Saldo Kas &amp; QRIS
            </span>
            <span className="text-[20px] font-semibold text-ink-primary tabular-nums mt-0.5">
              {formatRupiah(netBalance)}
            </span>
            <span className="text-[11.5px] text-ink-muted tabular-nums">
              Total bersih di SQLite lokal
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Sudah Cocok
            </span>
            <span className="text-[20px] font-semibold text-[#6FA6A2] tabular-nums mt-0.5">
              {formatRupiah(matchedTotal)}
            </span>
            <span className="text-[11.5px] text-ink-muted tabular-nums inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-[#6FA6A2]" />
              <span>{matchedRows.length} pos terverifikasi</span>
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Selisih Rekonsiliasi
            </span>
            <span
              className={`text-[20px] font-semibold tabular-nums mt-0.5 ${
                discrepancyRows.length > 0 ? 'text-[#D09B48]' : 'text-[#6FA6A2]'
              }`}
            >
              {discrepancyRows.length > 0 ? `${discrepancyRows.length} pos` : '0 selisih'}
            </span>
            <span className="text-[11.5px] text-ink-muted tabular-nums inline-flex items-center gap-1">
              {discrepancyRows.length > 0 ? (
                <>
                  <AlertCircle className="w-3 h-3 text-[#D09B48]" />
                  <span>Netto {formatRupiah(discrepancyNet, true)}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 text-[#6FA6A2]" />
                  <span>Semua mutasi sudah cocok</span>
                </>
              )}
            </span>
          </div>
        </section>

        {/* Tabel Transaksi */}
        <section aria-label="Daftar transaksi pembukuan lokal" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Catatan Transaksi QRIS &amp; Kas
            </h2>
            <span className="text-[11.5px] text-ink-muted">Sumber: astrolabe.sqlite</span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline shadow-[0_12px_32px_rgba(0,0,0,0.35)] overflow-hidden">
            {loading && transactions.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-ink-muted">
                Memuat catatan transaksi dari SQLite lokal...
              </div>
            ) : transactions.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-ink-muted">
                Belum ada transaksi tercatat di buku kas lokal.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline bg-composer-shell/60 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                      <th className="py-3 pl-5 pr-3 whitespace-nowrap">Tanggal</th>
                      <th className="py-3 px-3">Keterangan</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Nominal</th>
                      <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline text-[13px]">
                    {transactions.map((tx) => {
                      const isIncome = tx.amount >= 0
                      const isMatched = tx.status === 'matched'

                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-white/[0.025] transition-colors align-top"
                        >
                          <td className="py-3.5 pl-5 pr-3 whitespace-nowrap text-[12.5px] text-ink-secondary tabular-nums">
                            {tx.txDate}
                          </td>

                          <td className="py-3.5 px-3 min-w-[240px]">
                            <div className="text-ink-primary font-medium leading-snug">
                              {tx.description}
                            </div>
                            <div className="text-[11.5px] text-ink-muted mt-0.5">
                              {tx.source}
                              {tx.note ? ` · ${tx.note}` : ''}
                            </div>
                          </td>

                          <td
                            className={`py-3.5 px-3 text-right whitespace-nowrap font-semibold tabular-nums ${
                              isIncome ? 'text-[#6FA6A2]' : 'text-[#D07A6B]'
                            }`}
                          >
                            {formatRupiah(tx.amount, true)}
                          </td>

                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                            {isMatched ? (
                              <span className="text-[12.5px] font-medium text-[#6FA6A2]">
                                Cocok
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onReviewDiscrepancy(tx)}
                                className="text-[12.5px] font-medium text-[#D09B48] hover:text-[#DFB062] underline underline-offset-4 decoration-[#D09B48]/80 hover:decoration-[#DFB062] transition-colors"
                              >
                                Tinjau
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
