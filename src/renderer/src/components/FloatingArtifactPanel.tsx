import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Minus,
  PanelRightClose,
  Plus,
  RotateCcw,
  ShieldCheck,
  XCircle
} from 'lucide-react'
import type {
  ApprovalQueueRecord,
  ApprovalStatus,
  InventoryItemRecord,
  PurchaseOrderItem,
  TransactionRecord
} from '@shared/db'
import type { HitlMode } from '@shared/ipc'

interface FloatingArtifactPanelProps {
  open: boolean
  approval: ApprovalQueueRecord | null
  transactions: TransactionRecord[]
  inventory: InventoryItemRecord[]
  mode: HitlMode
  resolving: boolean
  onClose: () => void
  onResolve: (
    id: string,
    decision: Exclude<ApprovalStatus, 'pending_approval'>,
    revisionNote?: string | null,
    quantities?: Record<string, number>
  ) => Promise<void>
}

interface SupplierOrderGroup {
  supplierName: string
  poNumber?: string
  items: PurchaseOrderItem[]
}

function formatRupiah(amount: number): string {
  const abs = Math.abs(Math.round(amount))
  const formatted = abs.toLocaleString('id-ID')
  return amount < 0 ? `-Rp${formatted}` : `Rp${formatted}`
}

function getActionLabel(actionType: ApprovalQueueRecord['actionType']): string {
  switch (actionType) {
    case 'reconciliation':
      return 'Tinjauan Rekonsiliasi'
    case 'purchase_order':
      return 'Draf PO'
    case 'export_pdf':
      return 'Ekspor Dokumen'
    case 'record_transactions':
      return 'Catat Transaksi'
  }
}

function getStatusBadge(status: ApprovalStatus): {
  label: string
  className: string
} {
  switch (status) {
    case 'pending_approval':
      return {
        label: 'Menunggu persetujuan',
        className: 'bg-brass/15 text-brass border border-brass/30'
      }
    case 'approved':
      return {
        label: 'Disetujui',
        className: 'bg-teal-slate/40 text-teal-light border border-teal-light/30'
      }
    case 'revision_requested':
      return {
        label: 'Revisi diminta',
        className: 'bg-brass/15 text-brass border border-brass/30'
      }
    case 'rejected':
      return {
        label: 'Ditolak',
        className: 'bg-danger/15 text-danger border border-danger/30'
      }
  }
}

function extractPoOrders(approval: ApprovalQueueRecord): SupplierOrderGroup[] {
  if (approval.orders && approval.orders.length > 0) {
    return approval.orders.map((order) => ({
      supplierName: order.supplierName,
      poNumber: order.poNumber,
      items: order.items
    }))
  }
  const rawOrders = approval.payload?.orders
  if (Array.isArray(rawOrders) && rawOrders.length > 0) {
    return rawOrders
      .filter(
        (order): order is { supplierName?: string; poNumber?: string; items?: PurchaseOrderItem[] } =>
          typeof order === 'object' && order !== null && Array.isArray((order as { items?: unknown }).items)
      )
      .map((order) => ({
        supplierName:
          typeof order.supplierName === 'string' && order.supplierName.trim()
            ? order.supplierName
            : 'Pemasok Terdaftar',
        poNumber: typeof order.poNumber === 'string' ? order.poNumber : undefined,
        items: order.items ?? []
      }))
  }
  return []
}

function extractPoItems(approval: ApprovalQueueRecord): PurchaseOrderItem[] {
  const orders = extractPoOrders(approval)
  if (orders.length > 0) {
    return orders.flatMap((order) => order.items)
  }
  const rawItems = approval.payload?.items
  if (Array.isArray(rawItems)) {
    return rawItems as PurchaseOrderItem[]
  }
  return []
}

export function FloatingArtifactPanel({
  open,
  approval,
  transactions,
  inventory,
  mode,
  resolving,
  onClose,
  onResolve
}: FloatingArtifactPanelProps) {
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [revisionNote, setRevisionNote] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [entered, setEntered] = useState(false)
  const noteInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!approval) {
      setEntered(false)
      return
    }
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setEntered(true)
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [approval?.id])

  const poItems = useMemo(
    () => (approval && approval.actionType === 'purchase_order' ? extractPoItems(approval) : []),
    [approval]
  )

  useEffect(() => {
    if (!approval) return
    const nextQty: Record<string, number> = {}
    for (const item of poItems) {
      nextQty[item.skuId] = Math.max(1, Math.round(item.qty))
    }
    setQuantities(nextQty)
    setRevisionNote(approval.revisionNote ?? '')
    setNotice(null)
  }, [approval?.id, approval?.status, poItems])

  const supplierGroups = useMemo<SupplierOrderGroup[]>(() => {
    if (!approval || approval.actionType !== 'purchase_order') return []

    const directOrders = extractPoOrders(approval)
    if (directOrders.length > 0) {
      return directOrders
    }

    const inventoryBySku = new Map(inventory.map((item) => [item.id, item]))
    const poNumber =
      typeof approval.payload?.poNumber === 'string' ? approval.payload.poNumber : undefined

    const grouped = new Map<string, PurchaseOrderItem[]>()
    for (const item of poItems) {
      const inv = inventoryBySku.get(item.skuId)
      const supplierName = inv?.supplierName ?? 'Pemasok Terdaftar'
      const list = grouped.get(supplierName) ?? []
      list.push(item)
      grouped.set(supplierName, list)
    }

    return Array.from(grouped.entries()).map(([supplierName, items]) => ({
      supplierName,
      poNumber,
      items
    }))
  }, [approval, inventory, poItems])

  const totalEstimate = useMemo(
    () =>
      poItems.reduce((sum, item) => {
        const qty = quantities[item.skuId] ?? item.qty
        return sum + qty * item.unitPrice
      }, 0),
    [poItems, quantities]
  )

  const proposedTransactions = useMemo(() => {
    if (!approval || approval.actionType !== 'record_transactions') {
      return { entries: [] as TransactionRecord[], totalIn: 0, totalOut: 0 }
    }
    const raw = Array.isArray(approval.payload?.entries)
      ? (approval.payload.entries as Array<{
          txDate?: string
          description?: string
          source?: string
          amount?: number
          status?: 'matched' | 'discrepancy'
          note?: string | null
        }>)
      : []
    const entries: TransactionRecord[] = raw.map((item, idx) => ({
      id: `draft-tx-${idx}`,
      txDate: item.txDate ?? '-',
      description: item.description ?? 'Transaksi Kas',
      source: item.source ?? 'Kas',
      amount: typeof item.amount === 'number' ? item.amount : 0,
      status: item.status === 'discrepancy' ? 'discrepancy' : 'matched',
      note: item.note ?? null,
      createdAt: item.txDate ?? ''
    }))
    const totalIn = entries.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0)
    const totalOut = entries.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0)
    return { entries, totalIn, totalOut }
  }, [approval])

  const reconciliationMetrics = useMemo(() => {
    if (!approval || approval.actionType !== 'reconciliation') {
      return { matchedTotal: 0, discrepancyRows: [] as TransactionRecord[], discrepancyNet: 0 }
    }

    const report = approval.payload?.report as
      | {
          rows?: Array<{
            date?: string
            amount?: number
            transactionId?: string | null
            bankReference?: string
            registerAmount?: number
            status?: string
            reason?: string
          }>
        }
      | undefined

    if (report && Array.isArray(report.rows)) {
      const matchedTotal = report.rows
        .filter((r) => r.status === 'matched')
        .reduce((sum, r) => sum + (typeof r.amount === 'number' ? r.amount : 0), 0)

      const discrepancyRows: TransactionRecord[] = report.rows
        .filter((r) => r.status === 'discrepancy')
        .map((r, index) => {
          const amt = typeof r.amount === 'number' ? r.amount : 0
          const reasonLabel =
            r.reason === 'missing_from_register'
              ? 'Belum tercatat di buku kasir'
              : r.reason === 'missing_from_bank'
                ? 'Tidak ditemukan di mutasi QRIS'
                : r.reason === 'amount_mismatch'
                  ? `Selisih nominal (kasir: ${formatRupiah(r.registerAmount ?? 0)})`
                  : r.reason === 'pending_settlement'
                    ? 'Settlement tertunda (PENDING)'
                    : null
          return {
            id: r.transactionId || r.bankReference || `row-${index}`,
            txDate: r.date ?? '-',
            description: r.bankReference || r.transactionId || 'Transaksi QRIS',
            source: 'Mutasi QRIS',
            amount: amt,
            status: 'discrepancy',
            note: reasonLabel,
            createdAt: r.date ?? ''
          }
        })

      const discrepancyNet = discrepancyRows.reduce((sum, t) => sum + t.amount, 0)
      return { matchedTotal, discrepancyRows, discrepancyNet }
    }

    const payloadMatched =
      typeof approval.payload?.matchedTotal === 'number'
        ? approval.payload.matchedTotal
        : transactions
            .filter((t) => t.status === 'matched')
            .reduce((sum, t) => sum + t.amount, 0)

    const idList = Array.isArray(approval.payload?.discrepancyIds)
      ? approval.payload.discrepancyIds.filter((v): v is string => typeof v === 'string')
      : []

    const matchedByIds =
      idList.length > 0
        ? transactions.filter((t) => idList.includes(t.id))
        : transactions.filter((t) => t.status === 'discrepancy')

    const discrepancyNet = matchedByIds.reduce((sum, t) => sum + t.amount, 0)

    return {
      matchedTotal: payloadMatched,
      discrepancyRows: matchedByIds,
      discrepancyNet
    }
  }, [approval, transactions])

  if (!approval) {
    return null
  }

  const isVisible = open && entered
  const badge = getStatusBadge(approval.status)
  const isPending = approval.status === 'pending_approval'
  const controlsDisabled = !isPending || resolving || mode === 'read_only'

  const adjustQuantity = (skuId: string, delta: number) => {
    setQuantities((prev) => {
      const current = prev[skuId] ?? 1
      return { ...prev, [skuId]: Math.max(1, current + delta) }
    })
  }

  const handleAction = async (decision: Exclude<ApprovalStatus, 'pending_approval'>) => {
    if (mode === 'read_only') {
      setNotice('Mode baca saja aktif, ubah ke Tanya dulu untuk memproses persetujuan.')
      return
    }

    const trimmedNote = revisionNote.trim()
    if (decision === 'revision_requested' && !trimmedNote) {
      setNotice('Isi catatan revisi terlebih dahulu.')
      noteInputRef.current?.focus()
      return
    }

    setNotice(null)
    try {
      await onResolve(
        approval.id,
        decision,
        trimmedNote || null,
        approval.actionType === 'purchase_order' ? quantities : undefined
      )
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Keputusan gagal diproses. Coba beberapa saat lagi.'
      )
    }
  }

  return (
    <div
      className={`shrink-0 h-full overflow-hidden transition-[width] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isVisible ? 'w-[410px]' : 'w-0'
      }`}
    >
      <aside
        aria-label="Panel Artefak dan Persetujuan"
        aria-hidden={!isVisible}
        className={`w-[400px] h-[calc(100vh-20px)] m-[10px] ml-0 rounded-[16px] bg-floating border border-hairline shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden relative z-20 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isVisible
            ? 'translate-x-0 opacity-100 pointer-events-auto'
            : 'translate-x-[410px] opacity-0 pointer-events-none'
        }`}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-hairline flex items-start justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-composer-inner border border-composer-border text-ink-secondary">
              {getActionLabel(approval.actionType)}
            </span>
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${badge.className}`}>
              {badge.label}
            </span>
          </div>

          <h2 className="font-display text-[19px] leading-snug font-normal text-ink-primary truncate">
            {approval.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Tutup panel"
          aria-label="Tutup panel"
          tabIndex={isVisible ? 0 : -1}
          className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors shrink-0"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-4 flex flex-col gap-4">
        <p className="text-[12.5px] leading-relaxed text-ink-secondary">{approval.summary}</p>

        {/* Tinjauan Rekonsiliasi */}
        {approval.actionType === 'reconciliation' && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-composer-inner border border-composer-border p-3 flex flex-col gap-1">
                <span className="text-[11px] uppercase tracking-[0.05em] text-ink-muted">
                  Cocok
                </span>
                <span className="text-[17px] font-semibold text-teal-light tabular-nums">
                  {formatRupiah(reconciliationMetrics.matchedTotal)}
                </span>
                <span className="text-[11px] text-ink-muted">Rekap kasir &amp; QRIS</span>
              </div>

              <div className="rounded-xl bg-composer-inner border border-composer-border p-3 flex flex-col gap-1">
                <span className="text-[11px] uppercase tracking-[0.05em] text-ink-muted">
                  Selisih
                </span>
                <span className="text-[17px] font-semibold text-brass tabular-nums">
                  {reconciliationMetrics.discrepancyRows.length} pos
                </span>
                <span className="text-[11px] text-ink-muted tabular-nums">
                  Netto {formatRupiah(reconciliationMetrics.discrepancyNet)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-medium uppercase tracking-[0.05em] text-ink-muted">
                Daftar Transaksi Selisih
              </div>

              {reconciliationMetrics.discrepancyRows.length === 0 ? (
                <div className="rounded-xl bg-composer-inner border border-composer-border p-3 text-[12px] text-ink-muted">
                  Tidak ada pos selisih tersisa.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {reconciliationMetrics.discrepancyRows.map((tx) => (
                    <div
                      key={tx.id}
                      className="rounded-xl bg-composer-inner border border-composer-border p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <div className="text-[12.5px] font-medium text-ink-primary leading-snug">
                          {tx.description}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {tx.txDate} · {tx.source}
                        </div>
                        {tx.note && (
                          <div className="text-[11.5px] text-ink-secondary mt-1">{tx.note}</div>
                        )}
                      </div>

                      <div
                        className={`text-[12.5px] font-semibold tabular-nums shrink-0 ${
                          tx.amount < 0 ? 'text-danger' : 'text-brass'
                        }`}
                      >
                        {formatRupiah(tx.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* Draf PO */}
        {approval.actionType === 'purchase_order' && (
          <>
            <div className="flex flex-col gap-3">
              {supplierGroups.map((group) => (
                <div
                  key={group.poNumber ? `${group.supplierName}-${group.poNumber}` : group.supplierName}
                  className="rounded-xl bg-composer-inner border border-composer-border p-3.5 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-teal-light">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{group.supplierName}</span>
                    </span>
                    {group.poNumber && (
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {group.poNumber}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-3">
                    {group.items.map((item) => {
                      const currentQty = quantities[item.skuId] ?? item.qty
                      const subtotal = currentQty * item.unitPrice

                      return (
                        <div key={item.skuId} className="flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-medium text-ink-primary leading-snug">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-ink-muted tabular-nums">
                                {formatRupiah(item.unitPrice)} / {item.unit}
                              </div>
                            </div>

                            <div className="text-[12.5px] font-semibold text-ink-primary tabular-nums shrink-0">
                              {formatRupiah(subtotal)}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-ink-muted">Jumlah pesanan</span>
                            <div className="inline-flex items-center rounded-lg bg-floating border border-hairline overflow-hidden">
                              <button
                                type="button"
                                onClick={() => adjustQuantity(item.skuId, -1)}
                                disabled={controlsDisabled || currentQty <= 1}
                                aria-label={`Kurangi ${item.name}`}
                                className="w-7 h-7 inline-flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="min-w-[44px] px-2 text-center text-[12px] font-medium text-ink-primary tabular-nums">
                                {currentQty} {item.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustQuantity(item.skuId, 1)}
                                disabled={controlsDisabled}
                                aria-label={`Tambah ${item.name}`}
                                className="w-7 h-7 inline-flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-composer-inner border border-brass/35 p-3.5 flex items-center justify-between gap-3">
              <span className="text-[12.5px] font-medium text-ink-secondary">Total Estimasi</span>
              <span className="text-[17px] font-semibold text-brass tabular-nums">
                {formatRupiah(totalEstimate)}
              </span>
            </div>
          </>
        )}

        {/* Catat Transaksi Kas */}
        {approval.actionType === 'record_transactions' && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-composer-inner border border-composer-border p-3 flex flex-col gap-1">
                <span className="text-[11px] uppercase tracking-[0.05em] text-ink-muted">
                  Pemasukan
                </span>
                <span className="text-[17px] font-semibold text-teal-light tabular-nums">
                  {formatRupiah(proposedTransactions.totalIn)}
                </span>
                <span className="text-[11px] text-ink-muted">Kas masuk</span>
              </div>

              <div className="rounded-xl bg-composer-inner border border-composer-border p-3 flex flex-col gap-1">
                <span className="text-[11px] uppercase tracking-[0.05em] text-ink-muted">
                  Pengeluaran
                </span>
                <span className="text-[17px] font-semibold text-danger tabular-nums">
                  {formatRupiah(proposedTransactions.totalOut)}
                </span>
                <span className="text-[11px] text-ink-muted">Kas keluar</span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-medium uppercase tracking-[0.05em] text-ink-muted">
                Draf Transaksi ({proposedTransactions.entries.length} pos)
              </div>

              <div className="flex flex-col gap-2">
                {proposedTransactions.entries.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-xl bg-composer-inner border border-composer-border p-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <div className="text-[12.5px] font-medium text-ink-primary leading-snug">
                        {tx.description}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {tx.txDate} · {tx.source}
                      </div>
                      {tx.note && (
                        <div className="text-[11.5px] text-ink-secondary mt-1">{tx.note}</div>
                      )}
                    </div>

                    <div
                      className={`text-[12.5px] font-semibold tabular-nums shrink-0 ${
                        tx.amount < 0 ? 'text-danger' : 'text-teal-light'
                      }`}
                    >
                      {tx.amount > 0 ? `+${formatRupiah(tx.amount)}` : formatRupiah(tx.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Ekspor Dokumen */}
        {approval.actionType === 'export_pdf' && (
          <div className="rounded-xl bg-composer-inner border border-composer-border p-3.5 flex flex-col gap-2">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-teal-light">
              <FileText className="w-3.5 h-3.5" />
              <span>Pratinjau Dokumen</span>
            </div>
            {approval.lines && approval.lines.length > 0 ? (
              <div className="flex flex-col gap-1 text-[12px] text-ink-secondary">
                {approval.lines.map((line, idx) => (
                  <div key={idx}>{line}</div>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-ink-muted">Dokumen siap diterbitkan ke arsip lokal.</p>
            )}
          </div>
        )}

        {/* Post-decision status card */}
        {!isPending && (
          <div className="rounded-xl bg-composer-inner border border-hairline p-3.5 flex items-start gap-2.5">
            {approval.status === 'approved' ? (
              <CheckCircle2 className="w-4 h-4 text-teal-light shrink-0 mt-0.5" />
            ) : approval.status === 'revision_requested' ? (
              <RotateCcw className="w-4 h-4 text-brass shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
            )}
            <div className="text-[12px] leading-relaxed text-ink-secondary min-w-0">
              <div className="font-medium text-ink-primary">{badge.label}</div>
              {approval.revisionNote && (
                <div className="mt-1 text-ink-secondary">Catatan: {approval.revisionNote}</div>
              )}
              {approval.resolvedAt && (
                <div className="mt-1 text-[11px] text-ink-muted tabular-nums">
                  Diputuskan pada {approval.resolvedAt}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer HITL Actions */}
      <div className="border-t border-hairline p-4 bg-composer-shell/60 flex flex-col gap-2.5">
        {isPending ? (
          <>
            {mode === 'read_only' && (
              <div className="rounded-lg bg-composer-inner border border-brass/30 px-2.5 py-2 flex items-center gap-2 text-[11.5px] text-brass">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Mode baca saja aktif, ubah ke Tanya dulu untuk memproses persetujuan.</span>
              </div>
            )}

            <input
              ref={noteInputRef}
              type="text"
              value={revisionNote}
              onChange={(event) => setRevisionNote(event.target.value)}
              disabled={controlsDisabled}
              maxLength={2000}
              aria-label="Catatan revisi"
              placeholder="Catatan revisi (wajib jika memilih Minta Revisi)..."
              className="w-full rounded-lg bg-composer-inner border border-composer-border px-3 py-2 text-[12px] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-brass/50 disabled:opacity-50"
            />

            {notice && (
              <p role="status" className="text-[11.5px] text-brass">
                {notice}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => void handleAction('approved')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brass hover:bg-brass-hover text-[#141210] px-3 py-2 text-[12.5px] font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Setujui</span>
              </button>

              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => void handleAction('revision_requested')}
                className="inline-flex items-center justify-center rounded-lg bg-[#362F28] hover:bg-[#433A32] border border-hairline text-ink-primary px-2.5 py-2 text-[12px] font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Minta Revisi
              </button>

              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => void handleAction('rejected')}
                className="inline-flex items-center justify-center rounded-lg bg-[#362F28] hover:bg-[#433A32] border border-hairline text-danger px-2.5 py-2 text-[12px] font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Tolak
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 text-[12px] text-ink-muted">
            <span>Keputusan telah dicatat ke jejak audit lokal.</span>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-[#362F28] hover:bg-[#433A32] text-ink-primary text-[12px] transition-colors"
            >
              Tutup
            </button>
          </div>
        )}
      </div>
      </aside>
    </div>
  )
}
