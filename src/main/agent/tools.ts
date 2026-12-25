import { randomUUID } from 'node:crypto'
import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  enqueueApproval,
  listLowStock,
  listPurchaseOrders,
  listTransactions,
  upsertInventoryItem,
  upsertSupplier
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
export const transactionEntry = z.strictObject({
  txDate: text,
  description: text,
  source: text,
  amount: z.int(),
  status: z.enum(['matched', 'discrepancy']),
  note: z.string().nullable().optional()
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

function pickCol(row: Record<string, string>, keys: string[]): string | undefined {
  for (const [k, v] of Object.entries(row)) {
    const normalized = k.trim().toLowerCase().replace(/\s+/g, '_')
    if (keys.includes(normalized)) return v?.trim()
  }
  return undefined
}

function runImportStockCsv(args: { csv: string }, readOnly: boolean) {
  const start = performance.now()
  const parsed = parse(args.csv, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  }) as Array<Record<string, string>>

  if (parsed.length === 0) {
    throw new Error('CSV stok tidak memiliki baris data.')
  }

  const syncedItems: Array<{
    id: string
    name: string
    stock: number
    minStock: number
    unit: string
    unitPrice: number
    supplierName: string
  }> = []

  for (let i = 0; i < parsed.length; i++) {
    const row = parsed[i]
    const name = pickCol(row, ['nama_barang', 'nama', 'name', 'item', 'bahan'])
    if (!name) continue

    const id =
      pickCol(row, ['kode_sku', 'sku', 'id', 'kode']) ||
      `SKU-${String(i + 1).padStart(3, '0')}`
    const category = pickCol(row, ['kategori', 'category']) || 'Bahan Baku'
    const stockRaw = Number(pickCol(row, ['stok_saat_ini', 'stok', 'stock', 'qty']) ?? '0')
    const minRaw = Number(pickCol(row, ['batas_minimum', 'min_stock', 'minimum', 'min']) ?? '0')
    const unit = pickCol(row, ['satuan', 'unit']) || 'unit'
    const priceRaw = Number(
      (pickCol(row, ['harga_satuan', 'unit_price', 'harga', 'price']) ?? '0').replace(/[^\d.-]/g, '')
    )
    const supplierName = pickCol(row, ['pemasok', 'supplier', 'supplier_name']) || 'Pemasok Umum'
    const defaultOrderRaw = Number(
      pickCol(row, ['qty_pesan', 'default_order_qty', 'order_qty']) ?? '0'
    )

    const stockVal = Number.isFinite(stockRaw) ? stockRaw : 0
    const minVal = Number.isFinite(minRaw) ? minRaw : 0
    const priceVal = Number.isFinite(priceRaw) ? Math.max(0, Math.round(priceRaw)) : 0
    const defaultOrderQty =
      Number.isFinite(defaultOrderRaw) && defaultOrderRaw > 0
        ? defaultOrderRaw
        : Math.max(1, Math.ceil(minVal - stockVal))

    if (!readOnly) {
      const supplier = upsertSupplier({ name: supplierName, category })
      const saved = upsertInventoryItem({
        id,
        name,
        stock: stockVal,
        minStock: minVal,
        unit,
        unitPrice: priceVal,
        supplierId: supplier.id,
        defaultOrderQty
      })
      syncedItems.push({
        id: saved.id,
        name: saved.name,
        stock: saved.stock,
        minStock: saved.minStock,
        unit: saved.unit,
        unitPrice: saved.unitPrice,
        supplierName: saved.supplierName
      })
    } else {
      syncedItems.push({
        id,
        name,
        stock: stockVal,
        minStock: minVal,
        unit,
        unitPrice: priceVal,
        supplierName
      })
    }
  }

  const lowStockItems = syncedItems.filter((item) => item.stock < item.minStock)
  const summary = readOnly
    ? `${syncedItems.length} item CSV diperiksa (mode baca saja), ${lowStockItems.length} menipis`
    : `${syncedItems.length} item disinkronkan, ${lowStockItems.length} bahan baku menipis`

  return result(start, summary, {
    syncedToLocalDb: !readOnly,
    totalItems: syncedItems.length,
    lowStockCount: lowStockItems.length,
    lowStockItems
  })
}

function runRecordTransactions(args: {
  entries: Array<{
    txDate?: string
    description: string
    source: string
    amount: number
    status?: 'matched' | 'discrepancy'
    note?: string
  }>
}) {
  const start = performance.now()
  const today = new Date().toISOString().slice(0, 10)
  const entries = z.array(transactionEntry).min(1).parse(
    args.entries.map((entry) => ({
      txDate: entry.txDate?.trim() || today,
      description: entry.description.trim(),
      source: entry.source.trim(),
      amount: Math.round(entry.amount),
      status: entry.status ?? 'matched',
      note: entry.note?.trim() || null
    }))
  )
  const totalIn = entries.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0)
  const totalOut = entries.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0)
  const summaryParts = [`${entries.length} transaksi menunggu persetujuan`]
  if (totalIn > 0) summaryParts.push(`masuk Rp${totalIn.toLocaleString('id-ID')}`)
  if (totalOut > 0) summaryParts.push(`keluar Rp${totalOut.toLocaleString('id-ID')}`)
  const summary = summaryParts.join(' · ')
  return propose(start, 'record_transactions', 'Catat Transaksi Kas', summary, { entries })
}

function runDraftPurchaseOrder(args: {
  supplierId?: string
  quantities?: Record<string, number>
}) {
  const start = performance.now()
  const groups = new Map<string, z.infer<typeof order>>()
  const hasCustomQty = args.quantities && Object.keys(args.quantities).length > 0
  for (const sku of listLowStock()) {
    if (args.supplierId && sku.supplierId !== args.supplierId) continue
    if (hasCustomQty && !Object.hasOwn(args.quantities!, sku.id)) continue
    const po = groups.get(sku.supplierId) ?? {
      supplierId: sku.supplierId,
      supplierName: sku.supplierName,
      poNumber:
        'PO-' +
        new Date().toISOString().slice(0, 10).replace(/-/g, '') +
        '-' +
        randomUUID().slice(0, 6).toUpperCase(),
      items: [],
      totalAmount: 0
    }
    const overrideQty = args.quantities?.[sku.id]
    const qty =
      overrideQty !== undefined && overrideQty > 0
        ? overrideQty
        : sku.defaultOrderQty || Math.ceil(sku.minStock - sku.stock)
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
  const orders = z.array(order).parse(
    [...groups.values()].map((po) => ({
      ...po,
      totalAmount: Math.round(po.totalAmount)
    }))
  )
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
  import_stock_csv: 'Impor & Cek Stok dari CSV',
  check_low_stock: 'Cek Stok Bahan Baku',
  draft_purchase_order: 'Susun Draf Purchase Order',
  record_transactions: 'Catat Transaksi Kas & Penjualan',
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
      name: 'import_stock_csv',
      description:
        'Baca CSV stok bahan baku yang dilampirkan pengguna, sinkronkan ke database stok lokal (kecuali mode baca saja), lalu laporkan item yang stoknya di bawah batas minimum. Panggil tool ini terlebih dahulu sebelum draft_purchase_order jika pengguna melampirkan file CSV stok.',
      parameters: {
        type: 'object',
        properties: {
          csv: { type: 'string', description: 'Isi mentah file CSV stok bahan baku.' }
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
          },
          quantities: {
            type: 'object',
            description:
              'Opsional: peta kode SKU ke jumlah pesanan revisi (contoh {"BHN-001": 15, "BHN-002": 20}). Jika diisi, hanya SKU tersebut yang dimasukkan dengan jumlah baru.',
            additionalProperties: { type: 'number' }
          }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'record_transactions',
      description:
        'Ajukan pencatatan transaksi pemasukan (amount positif) atau pengeluaran (amount negatif) ke antrean persetujuan pemilik (HITL) sebelum ditulis ke buku kas SQLite lokal. Jangan langsung memanggil export_document_pdf laba rugi sebelum pemilik menyetujui pencatatan transaksi ini.',
      parameters: {
        type: 'object',
        properties: {
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                txDate: {
                  type: 'string',
                  description: 'Tanggal transaksi format YYYY-MM-DD (opsional, default hari ini).'
                },
                description: { type: 'string', description: 'Keterangan transaksi.' },
                source: {
                  type: 'string',
                  description: 'Kanal pembayaran, misalnya QRIS, Tunai, atau Transfer.'
                },
                amount: {
                  type: 'number',
                  description: 'Nominal rupiah bulat (positif untuk pemasukan, negatif untuk pengeluaran).'
                },
                note: { type: 'string', description: 'Catatan tambahan opsional.' }
              },
              required: ['description', 'source', 'amount'],
              additionalProperties: false
            }
          }
        },
        required: ['entries'],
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
    case 'import_stock_csv': {
      const args = z.strictObject({ csv: text.max(500000) }).parse(rawArgs ?? {})
      const res = runImportStockCsv(args, readOnly)
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'check_low_stock': {
      z.strictObject({}).parse(rawArgs ?? {})
      const res = runCheckLowStock()
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'record_transactions': {
      if (readOnly) {
        throw new Error('Mode baca saja aktif: pencatatan transaksi membutuhkan mode Tanya dulu.')
      }
      const args = z
        .strictObject({
          entries: z
            .array(
              z.strictObject({
                txDate: text.optional(),
                description: text,
                source: text,
                amount: z.number(),
                status: z.enum(['matched', 'discrepancy']).optional(),
                note: text.optional()
              })
            )
            .min(1)
        })
        .parse(rawArgs ?? {})
      const res = runRecordTransactions(args)
      return { structuredContent: res.structuredContent, text: res.content[0].text }
    }
    case 'draft_purchase_order': {
      if (readOnly) {
        throw new Error('Mode baca saja aktif: pembuatan draf PO membutuhkan mode Tanya dulu.')
      }
      const args = z
        .strictObject({
          supplierId: text.optional(),
          quantities: z.record(z.string(), z.number().positive()).optional()
        })
        .parse(rawArgs ?? {})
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
