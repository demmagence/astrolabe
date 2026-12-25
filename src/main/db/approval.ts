import { app, BrowserWindow } from 'electron'
import { mkdirSync, openSync, closeSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { ApprovalQueueRecord } from '@shared/db'
import { document, order, transactionEntry } from '../agent/tools'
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

function proposedTransactionsFor(entry: ApprovalQueueRecord) {
  return z.array(transactionEntry).min(1).parse(entry.payload.entries)
}

function isPendingSettlementRow(row: ReturnType<typeof adjustments>[number]): boolean {
  return 'reason' in row && row.reason === 'pending_settlement'
}

export function preview(entry: ApprovalQueueRecord) {
  if (entry.actionType === 'purchase_order') return { ...entry, orders: ordersFor(entry) }
  const lines =
    entry.actionType === 'export_pdf'
      ? linesFor(document.parse(entry.payload.document))
      : entry.actionType === 'record_transactions'
        ? proposedTransactionsFor(entry).map((tx) =>
            [tx.txDate, tx.description, tx.source, formatRp(tx.amount)].join(' · ')
          )
        : adjustments(entry).map((r) =>
            [
              r.transactionId ??
                ('bankReference' in r ? r.bankReference : undefined) ??
                'Tanpa catatan kasir',
              r.status === 'matched'
                ? 'Cocok'
                : isPendingSettlementRow(r)
                  ? 'Tertunda (PENDING)'
                  : 'Selisih',
              r.amount === undefined ? '' : 'Rp' + r.amount.toLocaleString('id-ID')
            ].join(' · ')
          )
  return { ...entry, lines }
}

function escHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function formatRp(amount: number): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString('id-ID')
  return amount < 0 ? `-Rp${abs}` : `Rp${abs}`
}

async function printPdf(draft: z.infer<typeof document>) {
  const profile = repo.getBusinessProfile()
  const businessName = profile?.businessName || 'Astrolabe'
  const businessType = profile?.businessType || 'Operasional Usaha'
  const printedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  const isPo = draft.type === 'purchase_order'
  const docBadge = isPo ? 'PURCHASE ORDER' : 'LAPORAN LABA RUGI'
  const docTitle = isPo
    ? `Purchase Order ${draft.order.poNumber} - ${businessName}`
    : `Laporan Laba Rugi - ${businessName}`

  const bodyHtml = isPo
    ? (() => {
        const po = draft.order
        const rowsHtml = po.items
          .map(
            (item, idx) => `
              <tr>
                <td class="num">${idx + 1}</td>
                <td>${escHtml(item.name)}</td>
                <td class="right">${item.qty} ${escHtml(item.unit)}</td>
                <td class="right">${formatRp(item.unitPrice)}</td>
                <td class="right strong">${formatRp(item.qty * item.unitPrice)}</td>
              </tr>`
          )
          .join('')

        return `
          <div class="meta-grid">
            <div class="meta-box">
              <div class="meta-label">Kepada Pemasok</div>
              <div class="meta-value">${escHtml(po.supplierName)}</div>
            </div>
            <div class="meta-box">
              <div class="meta-label">Nomor Purchase Order</div>
              <div class="meta-value mono">${escHtml(po.poNumber)}</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th class="num" style="width:36px">No</th>
                <th>Nama Barang</th>
                <th class="right" style="width:110px">Jumlah</th>
                <th class="right" style="width:125px">Harga Satuan</th>
                <th class="right" style="width:130px">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="total-wrap">
            <div class="total-box">
              <span class="total-label">Total Pembayaran</span>
              <span class="total-amount">${formatRp(po.totalAmount)}</span>
            </div>
          </div>

          <div class="sign-row">
            <div>
              <div class="meta-label">Status Persetujuan</div>
              <div class="status-ok">Disetujui oleh Pemilik (${escHtml(businessName)})</div>
            </div>
          </div>`
      })()
    : (() => {
        const r = draft.report
        const noteText =
          r.pendingCount > 0
            ? `Catatan: ${r.pendingCount} transaksi selisih (${formatRp(r.pendingAmount)}) berada di luar perhitungan kas bersih.`
            : 'Seluruh transaksi kas dan mutasi QRIS yang tercatat sudah cocok.'

        return `
          <div class="meta-grid">
            <div class="meta-box">
              <div class="meta-label">Nama Usaha</div>
              <div class="meta-value">${escHtml(businessName)}</div>
            </div>
            <div class="meta-box">
              <div class="meta-label">Basis Pencatatan</div>
              <div class="meta-value">Berbasis Kas Lokal</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Komponen Keuangan</th>
                <th class="right" style="width:180px">Nominal</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Penjualan Teridentifikasi</td>
                <td class="right">${formatRp(r.sales)}</td>
              </tr>
              <tr>
                <td>Total Kas Masuk</td>
                <td class="right">${formatRp(r.cashIn)}</td>
              </tr>
              <tr>
                <td>Total Kas Keluar</td>
                <td class="right">-${formatRp(r.cashOut)}</td>
              </tr>
              <tr class="highlight-row">
                <td class="strong">Laba Rugi Bersih</td>
                <td class="right strong">${formatRp(r.netProfit)}</td>
              </tr>
            </tbody>
          </table>

          <div class="note-box">${escHtml(noteText)}</div>`
      })()

  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${escHtml(docTitle)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Segoe UI", Arial, sans-serif;
    font-size: 13px;
    line-height: 1.5;
    color: #1c1814;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding-bottom: 16px;
    border-bottom: 2px solid #b38032;
    margin-bottom: 20px;
  }
  .biz-name { font-size: 22px; font-weight: 700; margin: 0; color: #161310; }
  .biz-type { font-size: 12px; color: #6e665c; margin: 2px 0 0; }
  .doc-right { text-align: right; }
  .doc-badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 6px;
    background: #f5efe4;
    color: #8f621c;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }
  .doc-date { font-size: 12px; color: #6e665c; margin-top: 6px; }
  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 20px;
  }
  .meta-box {
    background: #faf8f5;
    border: 1px solid #e7e1d8;
    border-radius: 8px;
    padding: 10px 14px;
  }
  .meta-label { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #7a7166; margin-bottom: 3px; }
  .meta-value { font-size: 13.5px; font-weight: 600; color: #1c1814; }
  .mono { font-family: Consolas, monospace; font-size: 12.5px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  th {
    background: #f4f0e8;
    color: #4f483f;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    text-align: left;
    padding: 9px 10px;
    border-bottom: 1px solid #ded7cb;
  }
  td {
    padding: 10px;
    border-bottom: 1px solid #eee9e1;
    vertical-align: top;
  }
  .num { text-align: center; color: #7a7166; }
  .right { text-align: right; font-variant-numeric: tabular-nums; }
  .strong { font-weight: 700; color: #161310; }
  .highlight-row td { background: #faf6ee; border-top: 1px solid #ded2be; border-bottom: 1.5px solid #b38032; }
  .total-wrap { display: flex; justify-content: flex-end; margin-bottom: 24px; }
  .total-box {
    background: #faf6ee;
    border: 1px solid #e2d2b5;
    border-radius: 8px;
    padding: 10px 16px;
    min-width: 240px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 20px;
  }
  .total-label { font-size: 12px; font-weight: 600; color: #5b5247; }
  .total-amount { font-size: 16px; font-weight: 700; color: #8f621c; font-variant-numeric: tabular-nums; }
  .sign-row { margin-top: 12px; padding-top: 14px; border-top: 1px dashed #e2dbd0; }
  .status-ok { font-size: 12.5px; font-weight: 600; color: #26695d; }
  .note-box {
    background: #faf8f5;
    border: 1px solid #e7e1d8;
    border-radius: 8px;
    padding: 10px 14px;
    font-size: 12px;
    color: #5b5247;
  }
  .footer {
    margin-top: 32px;
    padding-top: 10px;
    border-top: 1px solid #eee9e1;
    font-size: 11px;
    color: #8a8176;
    text-align: center;
  }
</style>
</head>
<body>
  <header class="header">
    <div>
      <h1 class="biz-name">${escHtml(businessName)}</h1>
      <p class="biz-type">${escHtml(businessType)}</p>
    </div>
    <div class="doc-right">
      <div class="doc-badge">${docBadge}</div>
      <div class="doc-date">Tanggal: ${escHtml(printedDate)}</div>
    </div>
  </header>

  ${bodyHtml}

  <footer class="footer">
    Dokumen ini diterbitkan secara lokal oleh ${escHtml(businessName)} melalui Astrolabe.
  </footer>
</body>
</html>`

  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, javascript: false }
  })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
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

function computePoTotal(items: Array<{ qty: number; unitPrice: number }>) {
  return z
    .int()
    .nonnegative()
    .parse(Math.round(items.reduce((n, i) => n + i.qty * i.unitPrice, 0)))
}

function approveOrders(entry: ApprovalQueueRecord, quantities: Record<string, number>) {
  const orders = ordersFor(entry)
  for (const po of orders) {
    for (const item of po.items) {
      if (Object.hasOwn(quantities, item.skuId)) item.qty = quantities[item.skuId]
    }
    po.totalAmount = computePoTotal(po.items)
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
    decision === 'approved' ? z.record(z.string(), z.number().positive()).parse(edits) : {}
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
      const pending = isPendingSettlementRow(row)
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
          status: pending ? 'discrepancy' : 'matched',
          note: pending ? 'Settlement QRIS tertunda (PENDING)' : 'Rekonsiliasi ' + id,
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
    const today = new Date().toISOString().slice(0, 10)
    const docTitle =
      typeof entry.payload.outputDocumentTitle === 'string' &&
      entry.payload.outputDocumentTitle.trim()
        ? entry.payload.outputDocumentTitle.trim()
        : `Laporan_Laba_Rugi_${today}.pdf`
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
      const adjustedTotal = computePoTotal(adjustedItems)
      const poDraft = document.parse({
        type: 'purchase_order',
        poId: String(entry.payload.poId ?? po.poNumber),
        order: { ...po, items: adjustedItems, totalAmount: adjustedTotal }
      })
      const supplierSlug = po.supplierName
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32)
      purchaseOrderPdfs.push({
        title: supplierSlug ? `${po.poNumber}_${supplierSlug}.pdf` : `${po.poNumber}.pdf`,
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

          if (entry.actionType === 'record_transactions') {
            const entries = proposedTransactionsFor(entry)
            let net = 0
            for (const tx of entries) {
              repo.upsertTransaction({
                txDate: tx.txDate,
                description: tx.description,
                source: tx.source,
                amount: tx.amount,
                status: tx.status,
                note: tx.note ?? 'Disetujui pemilik (' + id + ')'
              })
              net += tx.amount
            }
            summary = `${entries.length} transaksi dicatat ke buku kas lokal (Netto ${formatRp(net)})`
          }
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
              const pending = isPendingSettlementRow(row)
              if (!row.transactionId) {
                if ('date' in row && typeof row.date === 'string' && typeof row.amount === 'number') {
                  const ref = 'bankReference' in row ? row.bankReference : undefined
                  repo.upsertTransaction({
                    id: ref || undefined,
                    txDate: row.date,
                    description: ref ? `Mutasi QRIS (${ref})` : 'Mutasi QRIS',
                    source: 'QRIS',
                    amount: row.amount,
                    status: pending ? 'discrepancy' : 'matched',
                    note: pending ? 'Settlement QRIS tertunda (PENDING)' : 'Rekonsiliasi ' + id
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
              const nextNote = pending
                ? 'Settlement QRIS tertunda (PENDING)'
                : 'Rekonsiliasi ' + id
              repo.updateTransactionStatus(tx.id, nextStatus, nextNote)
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
            const preferredPdfTitle =
              draft.type === 'profit_loss'
                ? `Laporan_Laba_Rugi_${today}.pdf`
                : `${draft.order.poNumber}.pdf`
            const path = writePdfFile(folder, preferredPdfTitle, pdf)
            createdFiles.push(path)
            const displayDocTitle =
              draft.type === 'profit_loss'
                ? `Laporan Laba Rugi (${today})`
                : `${draft.order.poNumber} - ${draft.order.supplierName}`
            repo.addDocument({
              title: displayDocTitle,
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
