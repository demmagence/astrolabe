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

function runGetSalesSummary() {
  const start = performance.now()
  const report = salesSummary()
  return result(start, 'Laba rugi kas Rp' + report.netProfit.toLocaleString('id-ID'), {
    report
  })
}

function runReconcileQrisCsv(args: { csv: string; proposeAdjustment?: boolean }) {
  const start = performance.now()
  const report = reconcile(args.csv)
  const summary = report.matched + ' cocok, ' + report.discrepancies + ' selisih'
  return args.proposeAdjustment
    ? propose(start, 'reconciliation', 'Rekonsiliasi QRIS', summary, { report })
    : result(start, summary, { report })
}

function runCheckLowStock() {
  const start = performance.now()
  const items = listLowStock()
  return result(start, items.length + ' bahan baku menipis', { items })
}

function runDraftPurchaseOrder(args: { supplierId?: string }) {
  const start = performance.now()
  const groups = new Map<string, z.infer<typeof order>>()
  for (const sku of listLowStock()) {
    if (args.supplierId && sku.supplierId !== args.supplierId) continue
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

function runExportDocumentPdf(args: { type: 'profit_loss' | 'purchase_order'; poId?: string }) {
  const start = performance.now()
  const po = args.poId
    ? listPurchaseOrders().find((p) => p.id === args.poId || p.poNumber === args.poId)
    : undefined
  if (args.type === 'profit_loss' && args.poId) {
    throw new Error('Laporan laba rugi tidak memakai poId.')
  }
  if (args.type === 'purchase_order' && (!po || po.status === 'rejected')) {
    throw new Error('PO tidak ditemukan atau ditolak.')
  }
  const draft = document.parse(
    po
      ? {
          type: args.type,
          poId: po.id,
          order: {
            supplierId: po.supplierId,
            supplierName: po.supplierName,
            poNumber: po.poNumber,
            items: po.items,
            totalAmount: po.totalAmount
          }
        }
      : { type: args.type, report: salesSummary() }
  )
  const title = po ? 'PDF ' + po.poNumber : 'PDF Laba Rugi'
  return propose(start, 'export_pdf', title, title + ' menunggu persetujuan', {
    document: draft
  })
}

export const LOCAL_TOOL_TITLES: Record<string, string> = {
  get_sales_summary: 'Ringkasan Penjualan & Laba Rugi',
  reconcile_qris_csv: 'Rekonsiliasi Mutasi QRIS',
  check_low_stock: 'Cek Stok Bahan Baku',
  draft_purchase_order: 'Susun Draf Purchase Order',
  export_document_pdf: 'Siapkan Ekspor Dokumen PDF'
}

export const LOCAL_TOOL_SCHEMAS = [
  {
    type: 'function',
    function: {
      name: 'get_sales_summary',
      description:
        'Ambil ringkasan penjualan, kas masuk, kas keluar, dan laba rugi berbasis kas seluruh periode dari SQLite lokal.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'reconcile_qris_csv',
      description:
        'Cocokkan CSV mutasi QRIS (kolom tanggal, nominal, opsional id_transaksi) dengan catatan kasir lokal. Set proposeAdjustment=true hanya jika pemilik meminta mengajukan penyesuaian buku ke antrean persetujuan.',
      parameters: {
        type: 'object',
        properties: {
          csv: { type: 'string', description: 'Isi mentah file CSV mutasi QRIS.' },
          proposeAdjustment: {
            type: 'boolean',
            description: 'Ajukan hasil rekonsiliasi ke antrean persetujuan pemilik.'
          }
        },
        required: ['csv'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'check_low_stock',
      description:
        'Periksa daftar bahan baku yang stoknya di bawah batas minimum beserta nama pemasok dan harga beli terakhir.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'draft_purchase_order',
      description:
        'Susun draf Purchase Order per pemasok untuk bahan baku yang menipis dan masukkan ke antrean persetujuan pemilik.',
      parameters: {
        type: 'object',
        properties: {
          supplierId: {
            type: 'string',
            description: 'Opsional: filter ID pemasok tertentu (contoh SUP-01).'
          }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'export_document_pdf',
      description:
        'Siapkan draf ekspor dokumen PDF laporan laba rugi atau Purchase Order ke antrean persetujuan pemilik.',
      parameters: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['profit_loss', 'purchase_order'],
            description: 'Jenis dokumen PDF yang akan diekspor.'
          },
          poId: {
            type: 'string',
            description: 'Wajib diisi jika type adalah purchase_order.'
          }
        },
        required: ['type'],
        additionalProperties: false
      }
    }
  }
]

export function executeLocalTool(
  name: string,
  rawArgs: unknown,
  readOnly: boolean
): { structuredContent: Record<string, unknown>; text: string } {
  switch (name) {
    case 'get_sales_summary': {
      z.strictObject({}).parse(rawArgs ?? {})
      const res = runGetSalesSummary()
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'reconcile_qris_csv': {
      const args = z
        .strictObject({ csv: text.max(500000), proposeAdjustment: z.boolean().optional() })
        .parse(rawArgs ?? {})
      if (readOnly && args.proposeAdjustment) {
        throw new Error('Mode baca saja aktif: pengajuan penyesuaian buku dinonaktifkan.')
      }
      const res = runReconcileQrisCsv(args)
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'check_low_stock': {
      z.strictObject({}).parse(rawArgs ?? {})
      const res = runCheckLowStock()
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'draft_purchase_order': {
      if (readOnly) {
        throw new Error('Mode baca saja aktif: pembuatan draf PO membutuhkan mode Tanya dulu.')
      }
      const args = z.strictObject({ supplierId: text.optional() }).parse(rawArgs ?? {})
      const res = runDraftPurchaseOrder(args)
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'export_document_pdf': {
      if (readOnly) {
        throw new Error('Mode baca saja aktif: ekspor dokumen membutuhkan mode Tanya dulu.')
      }
      const args = z
        .strictObject({
          type: z.enum(['profit_loss', 'purchase_order']),
          poId: text.optional()
        })
        .parse(rawArgs ?? {})
      const res = runExportDocumentPdf(args)
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    default:
      throw new Error(`Alat lokal tidak dikenal: ${name}`)
  }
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
    () => runGetSalesSummary()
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
    (args) => runReconcileQrisCsv(args)
  )

  server.registerTool(
    'check_low_stock',
    {
      description: 'Bahan baku di bawah stok minimum beserta pemasok dan harga beli.',
      inputSchema: z.strictObject({}),
      outputSchema: z.strictObject({ ...metrics, items: z.array(stock) })
    },
    () => runCheckLowStock()
  )

  server.registerTool(
    'draft_purchase_order',
    {
      description:
        'Ajukan draf PO per pemasok untuk stok menipis. Tanpa supplierId, sertakan semua pemasok.',
      inputSchema: z.strictObject({ supplierId: text.optional() }),
      outputSchema: z.strictObject({ ...metrics, ...approval, orders: z.array(order).min(1) })
    },
    (args) => runDraftPurchaseOrder(args)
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
    (args) => runExportDocumentPdf(args)
  )
}
