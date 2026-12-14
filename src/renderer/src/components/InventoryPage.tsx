import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Package,
  Sparkles
} from 'lucide-react'
import type {
  ApprovalQueueRecord,
  InventoryItemRecord,
  PurchaseOrderRecord,
  PurchaseOrderStatus
} from '@shared/db'

interface InventoryPageProps {
  inventory: InventoryItemRecord[]
  purchaseOrders: PurchaseOrderRecord[]
  approvals: ApprovalQueueRecord[]
  loading: boolean
  workspaceName?: string
  onDraftPoWithAgent: (items: InventoryItemRecord[]) => void
  onReviewApproval: (approval: ApprovalQueueRecord) => void
}

function formatRupiah(amount: number): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString('id-ID')
  return amount < 0 ? `-Rp${abs}` : `Rp${abs}`
}

function getPoStatusBadge(status: PurchaseOrderStatus): { label: string; className: string } {
  switch (status) {
    case 'draft':
      return {
        label: 'Draf',
        className: 'bg-brass/15 text-[#D09B48] border border-[#D09B48]/30'
      }
    case 'approved':
      return {
        label: 'Disetujui',
        className: 'bg-teal-slate/35 text-[#6FA6A2] border border-[#6FA6A2]/30'
      }
    case 'rejected':
      return {
        label: 'Ditolak',
        className: 'bg-danger/15 text-[#D07A6B] border border-[#D07A6B]/30'
      }
  }
}

function formatDateLabel(raw: string): string {
  if (!raw) return '—'
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return raw
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date)
}

export function InventoryPage({
  inventory,
  purchaseOrders,
  approvals,
  loading,
  workspaceName = 'Workspace Lokal',
  onDraftPoWithAgent,
  onReviewApproval
}: InventoryPageProps) {
  const lowStockItems = inventory.filter((item) => item.stock < item.minStock)
  const draftPoCount = purchaseOrders.filter((po) => po.status === 'draft').length
  const approvedPoCount = purchaseOrders.filter((po) => po.status === 'approved').length

  const findPendingApprovalForPo = (po: PurchaseOrderRecord): ApprovalQueueRecord | undefined => {
    if (po.status !== 'draft') return undefined
    return approvals.find((entry) => {
      if (entry.actionType !== 'purchase_order' || entry.status !== 'pending_approval') {
        return false
      }
      return entry.payload?.poId === po.id || entry.payload?.poNumber === po.poNumber
    })
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
      <div className="w-full max-w-[740px] mx-auto flex flex-col gap-6 pb-8">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-tight font-normal tracking-[-0.015em] text-ink-primary">
              Stok &amp; PO Supplier
            </h1>
            <p className="text-[13px] text-ink-secondary mt-1">
              Pemantauan stok bahan baku minimum dan riwayat Purchase Order · {workspaceName}
            </p>
          </div>

          {lowStockItems.length > 0 && (
            <button
              type="button"
              onClick={() => onDraftPoWithAgent(lowStockItems)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[12.5px] font-semibold transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Susun Draf PO ({lowStockItems.length} SKU)</span>
            </button>
          )}
        </header>

        {/* Ringkasan Stok & PO */}
        <section
          aria-label="Ringkasan stok bahan baku dan Purchase Order"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Total SKU
            </span>
            <span className="text-[20px] font-semibold text-ink-primary tabular-nums mt-0.5">
              {inventory.length} bahan
            </span>
            <span className="text-[11.5px] text-ink-muted inline-flex items-center gap-1">
              <Package className="w-3 h-3 text-brass" />
              <span>Terdaftar di SQLite lokal</span>
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Stok Menipis
            </span>
            <span
              className={`text-[20px] font-semibold tabular-nums mt-0.5 ${
                lowStockItems.length > 0 ? 'text-[#D09B48]' : 'text-[#6FA6A2]'
              }`}
            >
              {lowStockItems.length > 0 ? `${lowStockItems.length} SKU` : 'Semua aman'}
            </span>
            <span className="text-[11.5px] text-ink-muted inline-flex items-center gap-1">
              {lowStockItems.length > 0 ? (
                <>
                  <AlertTriangle className="w-3 h-3 text-[#D09B48]" />
                  <span>Di bawah batas stok minimum</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 text-[#6FA6A2]" />
                  <span>Tidak ada bahan kritis</span>
                </>
              )}
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Purchase Order
            </span>
            <span className="text-[20px] font-semibold text-ink-primary tabular-nums mt-0.5">
              {purchaseOrders.length} PO
            </span>
            <span className="text-[11.5px] text-ink-muted tabular-nums">
              {draftPoCount} draf · {approvedPoCount} disetujui
            </span>
          </div>
        </section>

        {/* Daftar SKU Bahan Baku */}
        <section aria-label="Daftar SKU bahan baku" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Stok Bahan Baku
            </h2>
            <span className="text-[11.5px] text-ink-muted">Tabel: inventory_items</span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline shadow-[0_12px_32px_rgba(0,0,0,0.35)] overflow-hidden">
            {loading && inventory.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-ink-muted">
                Memuat daftar stok bahan baku dari SQLite lokal...
              </div>
            ) : inventory.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-ink-muted">
                Belum ada SKU bahan baku tercatat.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline bg-composer-shell/60 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                      <th className="py-3 pl-5 pr-3">Bahan Baku &amp; Pemasok</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Stok / Min</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Harga Satuan</th>
                      <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline text-[13px]">
                    {inventory.map((item) => {
                      const isLow = item.stock < item.minStock

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-white/[0.025] transition-colors align-middle"
                        >
                          <td className="py-3.5 pl-5 pr-3 min-w-[230px]">
                            <div className="text-ink-primary font-medium leading-snug">
                              {item.name}
                            </div>
                            <div className="text-[11.5px] text-ink-muted mt-0.5 inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3 shrink-0" />
                              <span>{item.supplierName}</span>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right whitespace-nowrap tabular-nums">
                            <span
                              className={`font-semibold ${
                                isLow ? 'text-[#D09B48]' : 'text-ink-primary'
                              }`}
                            >
                              {item.stock}
                            </span>
                            <span className="text-ink-muted text-[12px]">
                              {' '}
                              / {item.minStock} {item.unit}
                            </span>
                          </td>

                          <td className="py-3.5 px-3 text-right whitespace-nowrap tabular-nums text-ink-secondary">
                            {formatRupiah(item.unitPrice)}
                            <span className="text-[11.5px] text-ink-muted">/{item.unit}</span>
                          </td>

                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                            {isLow ? (
                              <button
                                type="button"
                                onClick={() => onDraftPoWithAgent([item])}
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#D09B48] hover:text-[#DFB062] underline underline-offset-4 decoration-[#D09B48]/80 transition-colors"
                              >
                                <span>Menipis · Buat PO</span>
                              </button>
                            ) : (
                              <span className="text-[12.5px] font-medium text-[#6FA6A2]">
                                Aman
                              </span>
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

        {/* Riwayat Draf & Purchase Order */}
        <section aria-label="Riwayat Purchase Order" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Daftar &amp; Riwayat Purchase Order
            </h2>
            <span className="text-[11.5px] text-ink-muted tabular-nums">
              {purchaseOrders.length} PO tercatat
            </span>
          </div>

          {purchaseOrders.length === 0 ? (
            <div className="rounded-2xl bg-floating border border-hairline px-5 py-7 text-center text-[12.5px] text-ink-muted">
              Belum ada Purchase Order yang disusun.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {purchaseOrders.map((po) => {
                const badge = getPoStatusBadge(po.status)
                const linkedApproval = findPendingApprovalForPo(po)

                return (
                  <article
                    key={po.id}
                    className="rounded-2xl bg-floating border border-hairline p-4 sm:p-5 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-semibold text-ink-primary tabular-nums">
                            {po.poNumber}
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[11.5px] text-ink-muted tabular-nums">
                            {formatDateLabel(po.updatedAt || po.createdAt)}
                          </span>
                        </div>
                        <div className="text-[12px] text-ink-secondary inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-[#6FA6A2] shrink-0" />
                          <span>{po.supplierName}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="text-[11px] text-ink-muted">Total PO</div>
                          <div className="text-[15px] font-semibold text-ink-primary tabular-nums">
                            {formatRupiah(po.totalAmount)}
                          </div>
                        </div>

                        {linkedApproval && (
                          <button
                            type="button"
                            onClick={() => onReviewApproval(linkedApproval)}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[12.5px] font-semibold transition-colors"
                          >
                            <span>Tinjau</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {po.items.length > 0 && (
                      <div className="pt-2.5 border-t border-hairline flex flex-col gap-1.5">
                        {po.items.map((item) => (
                          <div
                            key={`${po.id}-${item.skuId}`}
                            className="flex items-center justify-between gap-3 text-[12.5px]"
                          >
                            <span className="text-ink-secondary truncate">
                              {item.name}{' '}
                              <span className="text-ink-muted tabular-nums">
                                ({item.qty} {item.unit} × {formatRupiah(item.unitPrice)})
                              </span>
                            </span>
                            <span className="text-ink-primary font-medium tabular-nums shrink-0">
                              {formatRupiah(item.qty * item.unitPrice)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
