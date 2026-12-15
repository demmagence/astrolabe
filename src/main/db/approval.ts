import { app, BrowserWindow } from 'electron'
import { mkdirSync, openSync, closeSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { ApprovalQueueRecord } from '@shared/db'
import { document, order } from '../agent/tools'
import { reconciliation } from '../agent/reconcile'
import { getDatabase } from './database'
import * as repo from './repository'

export function approvalMode(value?: unknown) {
  const db = getDatabase()
  if (value !== undefined) {
    const mode = z.enum(['ask', 'read_only']).parse(value)
    db.prepare('INSERT OR REPLACE INTO approval_settings (id,mode) VALUES (1,?)').run(mode)
  }
  return repo.isReadOnly() ? 'read_only' : 'ask'
}

function ordersFor(entry: ApprovalQueueRecord) {
  if (entry.payload.orders) return z.array(order).min(1).parse(entry.payload.orders)
  // ponytail: Older demo proposals refer to an existing draft.
  const po = repo
    .listPurchaseOrders()
    .find((p) => p.id === entry.payload.poId && p.status === 'draft')
  if (!po) throw new Error('Draf PO tidak tersedia.')
  return [
    order.parse({
      poNumber: po.poNumber,
      supplierId: po.supplierId,
      supplierName: po.supplierName,
      items: po.items,
      totalAmount: po.totalAmount
    })
  ]
}

function linesFor(doc: z.infer<typeof document>) {
  const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID')
  if (doc.type === 'profit_loss') {
    const r = doc.report
    return [
      'Laba rugi berbasis kas',
      'Penjualan ' + rp(r.sales),
      'Kas masuk ' + rp(r.cashIn),
      'Kas keluar ' + rp(r.cashOut),
      'Laba rugi ' + rp(r.netProfit),
      r.pendingCount + ' transaksi selisih di luar perhitungan (' + rp(r.pendingAmount) + ')'
    ]
  }
  const po = doc.order
  return [
    po.poNumber,
    po.supplierName,
    ...po.items.map((i) => i.name + ' - ' + i.qty + ' ' + i.unit + ' × ' + rp(i.unitPrice)),
    'Total ' + rp(po.totalAmount)
  ]
}

function adjustments(entry: ApprovalQueueRecord) {
  if (entry.payload.report) return reconciliation.parse(entry.payload.report).rows
  return z
    .array(z.string())
    .min(1)
    .parse(entry.payload.discrepancyIds)
    .map((transactionId) => ({
      transactionId,
      status: 'discrepancy' as const,
      amount: undefined,
      registerAmount: undefined
    }))
}

export function preview(entry: ApprovalQueueRecord) {
  if (entry.actionType === 'purchase_order') return { ...entry, orders: ordersFor(entry) }
  const lines =
    entry.actionType === 'export_pdf'
      ? linesFor(document.parse(entry.payload.document))
      : adjustments(entry).map((r) =>
          [
            r.transactionId ?? 'Tanpa catatan kasir',
            r.status === 'matched' ? 'Cocok' : 'Selisih',
            r.amount === undefined ? '' : 'Rp' + r.amount.toLocaleString('id-ID')
          ].join(' · ')
        )
  return { ...entry, lines }
}

async function printPdf(draft: z.infer<typeof document>) {
  const lines = linesFor(draft)
  const businessLabel = repo.getBusinessProfile()?.businessName || 'Astrolabe'
  const subtitle =
    draft.type === 'profit_loss'
      ? `Laporan Laba Rugi - ${businessLabel}`
      : `Purchase Order - ${businessLabel}`
  const content = lines
    .join('\n\n')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, javascript: false }
  })
  try {
    const html =
      '<meta charset="utf-8"><style>body{font:15px/1.6 Arial,sans-serif;color:#1b1815;margin:44px}h1{margin:0 0 4px;font-size:24px}p.sub{margin:0 0 24px;color:#666;font-size:13px}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;border-top:1px solid #ddd;padding-top:18px}</style><h1>Astrolabe</h1><p class="sub">' +
      subtitle +
      '</p><pre>' +
      content +
      '</pre>'
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    return await win.webContents.printToPDF({ pageSize: 'A4' })
  } finally {
    win.destroy()
  }
}

function computeProfitLossSummary(transactions: ReturnType<typeof repo.listTransactions>) {
  const totals = {
    sales: 0,
    cashIn: 0,
    cashOut: 0,
    netProfit: 0,
    pendingCount: 0,
    pendingAmount: 0
  }
  for (const tx of transactions) {
    if (tx.status === 'discrepancy') {
      totals.pendingCount++
      totals.pendingAmount += tx.amount
    } else if (tx.amount > 0) {
      totals.cashIn += tx.amount
      if (/penjualan|qris|pos|sales/i.test(tx.description + ' ' + tx.source)) {
        totals.sales += tx.amount
      }
    } else {
      totals.cashOut -= tx.amount
    }
  }
  totals.netProfit = totals.cashIn - totals.cashOut
  return totals
}

function writePdfFile(folder: string, preferredName: string, pdf: Buffer): string {
  mkdirSync(folder, { recursive: true })
  const safeBase = preferredName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '')
  const candidate = join(folder, `${safeBase || randomUUID()}.pdf`)
  try {
    const fd = openSync(candidate, 'wx')
    try {
      writeFileSync(fd, pdf)
    } finally {
      closeSync(fd)
    }
    return candidate
  } catch {
    const fallback = join(folder, `${safeBase || 'dokumen'}-${randomUUID().slice(0, 8)}.pdf`)
    const fd = openSync(fallback, 'wx')
    try {
      writeFileSync(fd, pdf)
    } finally {
      closeSync(fd)
    }
    return fallback
  }
}

function approveOrders(entry: ApprovalQueueRecord, quantities: Record<string, number>) {
  const orders = ordersFor(entry)
  for (const po of orders) {
    for (const item of po.items) {
      if (Object.hasOwn(quantities, item.skuId)) item.qty = quantities[item.skuId]
    }
    po.totalAmount = z
      .int()
      .nonnegative()
      .parse(po.items.reduce((n, i) => n + i.qty * i.unitPrice, 0))
    if (entry.payload.poId) {
      const info = getDatabase()
        .prepare(
          "UPDATE purchase_orders SET items_json=?,total_amount=?,status='approved',updated_at=datetime('now') WHERE id=? AND status='draft'"
        )
        .run(JSON.stringify(po.items), po.totalAmount, entry.payload.poId)
      if (!info.changes) throw new Error('Draf sudah berubah.')
    } else repo.createPurchaseOrder({ ...po, status: 'approved' })

    const updateStock = getDatabase().prepare(
      "UPDATE inventory_items SET stock = stock + ?, updated_at = datetime('now') WHERE id = ?"
    )
    for (const item of po.items) {
      updateStock.run(item.qty, item.skuId)
    }
  }
  entry.payload.orders = orders
  if (entry.payload.poId) entry.payload.items = orders[0].items
  return orders.map((po) => po.poNumber + ' Rp' + po.totalAmount.toLocaleString('id-ID')).join(', ')
}

export async function decide(
  id: string,
  value: unknown,
  note?: string | null,
  edits: unknown = {}
) {
  repo.requireWritable()
  const decision = z.enum(['approved', 'revision_requested', 'rejected']).parse(value)
  const revision =
    decision === 'revision_requested' ? z.string().trim().min(1).max(2000).parse(note) : null
  const quantities =
    decision === 'approved' ? z.record(z.string(), z.int().positive()).parse(edits) : {}
  const entry = repo.listApprovals('pending_approval').find((row) => row.id === id)
  if (!entry) throw new Error('Proposal sudah diproses atau tidak ditemukan.')
  const draft =
    decision === 'approved' && entry.actionType === 'export_pdf'
      ? document.parse(entry.payload.document)
      : null
  const pdf = draft ? await printPdf(draft) : null

  let reconciliationPdf: { title: string; buffer: Buffer } | null = null
  if (decision === 'approved' && entry.actionType === 'reconciliation') {
    const statusById = new Map<string, 'matched' | 'discrepancy'>()
    const newTransactions: ReturnType<typeof repo.listTransactions> = []
    for (const row of adjustments(entry)) {
      if (row.transactionId) {
        statusById.set(row.transactionId, entry.payload.report ? row.status : 'matched')
      } else if ('date' in row && typeof row.date === 'string' && typeof row.amount === 'number') {
        const ref = 'bankReference' in row ? row.bankReference : undefined
        newTransactions.push({
          id: ref || `QRIS-${row.date}`,
          txDate: row.date,
          description: ref ? `Mutasi QRIS (${ref})` : 'Mutasi QRIS',
          source: 'QRIS',
          amount: row.amount,
          status: 'matched',
          note: 'Rekonsiliasi ' + id,
          createdAt: new Date().toISOString()
        })
      }
    }
    const projectedTransactions = [
      ...repo.listTransactions().map((tx) => {
        const nextStatus = statusById.get(tx.id)
        return nextStatus ? { ...tx, status: nextStatus } : tx
      }),
      ...newTransactions
    ]
    const report = computeProfitLossSummary(projectedTransactions)
    const docTitle =
      typeof entry.payload.outputDocumentTitle === 'string' &&
      entry.payload.outputDocumentTitle.trim()
        ? entry.payload.outputDocumentTitle.trim()
        : 'Laporan_Laba_Rugi_Des2026.pdf'
    reconciliationPdf = {
      title: docTitle,
      buffer: await printPdf({ type: 'profit_loss', report })
    }
  }

  const purchaseOrderPdfs: Array<{ title: string; buffer: Buffer }> = []
  if (decision === 'approved' && entry.actionType === 'purchase_order') {
    const orders = ordersFor(entry)
    for (const po of orders) {
      const adjustedItems = po.items.map((item) => ({
        ...item,
        qty: Object.hasOwn(quantities, item.skuId) ? quantities[item.skuId] : item.qty
      }))
      const adjustedTotal = z
        .int()
        .nonnegative()
        .parse(adjustedItems.reduce((n, i) => n + i.qty * i.unitPrice, 0))
      const poDraft = document.parse({
        type: 'purchase_order',
        poId: String(entry.payload.poId ?? po.poNumber),
        order: { ...po, items: adjustedItems, totalAmount: adjustedTotal }
      })
      purchaseOrderPdfs.push({
        title: `${po.poNumber}.pdf`,
        buffer: await printPdf(poDraft)
      })
    }
  }

  const db = getDatabase()
  const createdFiles: string[] = []
  try {
    return db
      .transaction(() => {
        repo.requireWritable()
        const claim = db
          .prepare(
            "UPDATE approval_queue SET status=?,revision_note=?,resolved_at=datetime('now') WHERE id=? AND status='pending_approval' AND payload_json=?"
          )
          .run(decision, revision, id, JSON.stringify(entry.payload))
        if (!claim.changes) throw new Error('Proposal sudah berubah.')
        let summary = entry.title + ' - ' + (revision ?? entry.summary)
        if (decision === 'approved') {
          const folder = join(app.getPath('documents'), 'Astrolabe')
          const today = new Date().toISOString().slice(0, 10)

          if (entry.actionType === 'purchase_order') {
            summary = approveOrders(entry, quantities)
            for (const poDoc of purchaseOrderPdfs) {
              const path = writePdfFile(folder, poDoc.title, poDoc.buffer)
              createdFiles.push(path)
              repo.addDocument({
                title: poDoc.title,
                docType: 'Purchase Order',
                filePath: path,
                sizeLabel: Math.max(1, Math.ceil(poDoc.buffer.length / 1024)) + ' KB',
                createdDate: today
              })
              entry.payload.filePath = path
            }
          }
          if (entry.actionType === 'reconciliation') {
            const transactions = new Map(repo.listTransactions().map((t) => [t.id, t]))
            for (const row of adjustments(entry)) {
              if (!row.transactionId) {
                if ('date' in row && typeof row.date === 'string' && typeof row.amount === 'number') {
                  const ref = 'bankReference' in row ? row.bankReference : undefined
                  repo.upsertTransaction({
                    id: ref || undefined,
                    txDate: row.date,
                    description: ref ? `Mutasi QRIS (${ref})` : 'Mutasi QRIS',
                    source: 'QRIS',
                    amount: row.amount,
                    status: 'matched',
                    note: 'Rekonsiliasi ' + id
                  })
                }
                continue
              }
              const tx = transactions.get(row.transactionId)
              const expected =
                row.registerAmount ?? (row.status === 'matched' ? row.amount : undefined)
              if (!tx || (expected !== undefined && tx.amount !== expected))
                throw new Error('Transaksi sudah berubah.')
              const nextStatus = entry.payload.report ? row.status : 'matched'
              repo.updateTransactionStatus(tx.id, nextStatus, 'Rekonsiliasi ' + id)
            }
            if (reconciliationPdf) {
              const path = writePdfFile(folder, reconciliationPdf.title, reconciliationPdf.buffer)
              createdFiles.push(path)
              repo.addDocument({
                title: reconciliationPdf.title,
                docType: 'Laba Rugi',
                filePath: path,
                sizeLabel: Math.max(1, Math.ceil(reconciliationPdf.buffer.length / 1024)) + ' KB',
                createdDate: today
              })
              entry.payload.filePath = path
            }
          }
          if (pdf && draft) {
            if (draft.type === 'purchase_order') {
              const current = repo.listPurchaseOrders().find((po) => po.id === draft.poId)
              if (
                !current ||
                current.status === 'rejected' ||
                current.totalAmount !== draft.order.totalAmount ||
                JSON.stringify(current.items) !== JSON.stringify(draft.order.items)
              )
                throw new Error('PO sudah berubah. Ajukan ekspor baru.')
            }
            const path = writePdfFile(folder, entry.title, pdf)
            createdFiles.push(path)
            repo.addDocument({
              title: entry.title,
              docType: draft.type === 'profit_loss' ? 'Laba Rugi' : 'Purchase Order',
              filePath: path,
              sizeLabel: Math.max(1, Math.ceil(pdf.length / 1024)) + ' KB',
              createdDate: today
            })
            entry.payload.filePath = path
            summary = entry.title + ' - ' + path
          }
          db.prepare('UPDATE approval_queue SET payload_json=? WHERE id=?').run(
            JSON.stringify(entry.payload),
            id
          )
        }
        repo.appendAuditLog({ approvalId: id, actionType: entry.actionType, decision, summary })
        return repo.listApprovals(decision).find((a) => a.id === id)!
      })
      .immediate()
  } catch (error) {
    for (const file of createdFiles) {
      try {
        unlinkSync(file)
      } catch {
        // ignore cleanup failure
      }
    }
    throw error
  }
}
