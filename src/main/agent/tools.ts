import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  enqueueApproval,
  listLowStock,
  listPurchaseOrders,
  listTransactions
} from '../db/repository'
import type { ApprovalActionType } from '@shared/db'
import { reconcile, reconciliation } from './reconcile'

const text = z.string().trim().min(1)
const money = z.int().nonnegative()
const metrics = { summary: text, ms: z.number().nonnegative() }
const approval = { status: z.literal('pending_approval'), approvalId: text }
const sales = z.strictObject({
  sales: money,
  cashIn: money,
  cashOut: money,
  netProfit: z.int(),
  pendingCount: money,
  pendingAmount: z.int()
})
const item = z.strictObject({
  skuId: text,
  name: text,
  unit: text,
  qty: z.number().positive(),
  unitPrice: money
})
export const order = z.strictObject({
  supplierId: text,
  supplierName: text,
  poNumber: text,
  items: z.array(item).min(1),
  totalAmount: money
})
const stock = z.strictObject({
  id: text,
  name: text,
  unit: text,
  stock: z.number(),
  minStock: z.number(),
  unitPrice: money,
  supplierId: text,
  supplierName: text,
  defaultOrderQty: z.number().nonnegative(),
  updatedAt: text
})
export const document = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('profit_loss'), report: sales }),
  z.strictObject({ type: z.literal('purchase_order'), poId: text, order })
])

function salesSummary() {
  // ponytail: The ledger has signed amounts, no expense categories. Report settled cash flow only.
  const totals = {
    sales: 0,
    cashIn: 0,
    cashOut: 0,
    netProfit: 0,
    pendingCount: 0,
    pendingAmount: 0
  }
  for (const tx of listTransactions()) {
    if (tx.status === 'discrepancy') {
      totals.pendingCount++
      totals.pendingAmount += tx.amount
    } else if (tx.amount > 0) {
      totals.cashIn += tx.amount
      if (/penjualan|qris|pos|sales/i.test(tx.description + ' ' + tx.source))
        totals.sales += tx.amount
    } else totals.cashOut -= tx.amount
  }
  totals.netProfit = totals.cashIn - totals.cashOut
  return sales.parse(totals)
}

function result(start: number, summary: string, data: Record<string, unknown>) {
  const structuredContent = { ...data, summary, ms: Math.ceil(performance.now() - start) }
  return {
    structuredContent,
    content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }]
  }
}

function propose(
  start: number,
  actionType: ApprovalActionType,
  title: string,
  summary: string,
  payload: Record<string, unknown>
) {
  const entry = enqueueApproval({ taskId: randomUUID(), actionType, title, summary, payload })
  return result(start, summary, { ...payload, status: entry.status, approvalId: entry.id })
}

export function registerTools(server: McpServer) {
  server.registerTool(
    'get_sales_summary',
    {
      description:
        'Penjualan dan laba rugi berbasis kas seluruh periode. Transaksi selisih dihitung terpisah.',
      inputSchema: z.strictObject({}),
      outputSchema: z.strictObject({ ...metrics, report: sales })
    },
    () => {
      const start = performance.now()
      const report = salesSummary()
      return result(start, 'Laba rugi kas Rp' + report.netProfit.toLocaleString('id-ID'), {
        report
      })
    }
  )

  server.registerTool(
    'reconcile_qris_csv',
    {
      description:
        'Cocokkan CSV tanggal,nominal dan opsional id_transaksi dengan QRIS pada tanggal terkait. Gunakan tanggal seperti catatan kasir (contoh 12 Des). Ajukan jurnal hanya bila diminta.',
      inputSchema: z.strictObject({
        csv: text.max(500000),
        proposeAdjustment: z.boolean().optional()
      }),
      outputSchema: z.strictObject({
        ...metrics,
        report: reconciliation,
        ...z.strictObject(approval).partial().shape
      })
    },
    ({ csv, proposeAdjustment }) => {
      const start = performance.now()
      const report = reconcile(csv)
      const summary = report.matched + ' cocok, ' + report.discrepancies + ' selisih'
      return proposeAdjustment
        ? propose(start, 'reconciliation', 'Rekonsiliasi QRIS', summary, { report })
        : result(start, summary, { report })
    }
  )

  server.registerTool(
    'check_low_stock',
    {
      description: 'Bahan baku di bawah stok minimum beserta pemasok dan harga beli.',
      inputSchema: z.strictObject({}),
      outputSchema: z.strictObject({ ...metrics, items: z.array(stock) })
    },
    () => {
      const start = performance.now()
      const items = listLowStock()
      return result(start, items.length + ' bahan baku menipis', { items })
    }
  )

  server.registerTool(
    'draft_purchase_order',
    {
      description:
        'Ajukan draf PO per pemasok untuk stok menipis. Tanpa supplierId, sertakan semua pemasok.',
      inputSchema: z.strictObject({ supplierId: text.optional() }),
      outputSchema: z.strictObject({ ...metrics, ...approval, orders: z.array(order).min(1) })
    },
    ({ supplierId }) => {
      const start = performance.now()
      const groups = new Map<string, z.infer<typeof order>>()
      for (const sku of listLowStock()) {
        if (supplierId && sku.supplierId !== supplierId) continue
        const po = groups.get(sku.supplierId) ?? {
          supplierId: sku.supplierId,
          supplierName: sku.supplierName,
          poNumber: 'PO-' + randomUUID(),
          items: [],
          totalAmount: 0
        }
        const qty = sku.defaultOrderQty || Math.ceil(sku.minStock - sku.stock)
        po.items.push({
          skuId: sku.id,
          name: sku.name,
          unit: sku.unit,
          qty,
          unitPrice: sku.unitPrice
        })
        po.totalAmount += qty * sku.unitPrice
        groups.set(sku.supplierId, po)
      }
      if (!groups.size) throw new Error('Tidak ada stok menipis untuk dipesan.')
      const orders = z.array(order).parse([...groups.values()])
      return propose(
        start,
        'purchase_order',
        'Draf pesanan',
        orders.length + ' PO menunggu persetujuan',
        { orders }
      )
    }
  )

  server.registerTool(
    'export_document_pdf',
    {
      description:
        'Siapkan ekspor PDF laba rugi atau PO berdasarkan poId. Penerbitan menunggu persetujuan pemilik.',
      inputSchema: z.strictObject({
        type: z.enum(['profit_loss', 'purchase_order']),
        poId: text.optional()
      }),
      outputSchema: z.strictObject({ ...metrics, ...approval, document })
    },
    ({ type, poId }) => {
      const start = performance.now()
      const po = poId
        ? listPurchaseOrders().find((p) => p.id === poId || p.poNumber === poId)
        : undefined
      if (type === 'profit_loss' && poId) throw new Error('Laporan laba rugi tidak memakai poId.')
      if (type === 'purchase_order' && (!po || po.status === 'rejected'))
        throw new Error('PO tidak ditemukan atau ditolak.')
      const draft = document.parse(
        po
          ? {
              type,
              poId: po.id,
              order: {
                supplierId: po.supplierId,
                supplierName: po.supplierName,
                poNumber: po.poNumber,
                items: po.items,
                totalAmount: po.totalAmount
              }
            }
          : { type, report: salesSummary() }
      )
      const title = po ? 'PDF ' + po.poNumber : 'PDF Laba Rugi'
      return propose(start, 'export_pdf', title, title + ' menunggu persetujuan', {
        document: draft
      })
    }
  )
}
