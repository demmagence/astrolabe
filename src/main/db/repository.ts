import { randomUUID } from 'crypto'
import type {
  AddDocumentInput,
  AppendAuditLogInput,
  ApprovalActionType,
  ApprovalQueueRecord,
  ApprovalStatus,
  AuditLogRecord,
  BusinessProfileRecord,
  CreatePurchaseOrderInput,
  DatabaseSummary,
  DocumentRecord,
  EnqueueApprovalInput,
  InventoryItemRecord,
  PurchaseOrderItem,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  SaveBusinessProfileInput,
  SupplierRecord,
  TransactionRecord,
  TransactionStatus,
  UpsertTransactionInput
} from '@shared/db'
import { getDatabase, getDatabasePath } from './database'
import { resetDemoData as runResetDemoData } from './seed'

interface RawSupplierRow {
  id: string
  name: string
  category: string
  contact_phone: string | null
  created_at: string
}

interface RawTransactionRow {
  id: string
  tx_date: string
  description: string
  source: string
  amount: number
  status: TransactionStatus
  note: string | null
  created_at: string
}

interface RawInventoryRow {
  id: string
  name: string
  stock: number
  min_stock: number
  unit: string
  unit_price: number
  supplier_id: string
  supplier_name: string
  default_order_qty: number
  updated_at: string
}

interface RawPurchaseOrderRow {
  id: string
  po_number: string
  supplier_id: string
  supplier_name: string
  items_json: string
  total_amount: number
  status: PurchaseOrderStatus
  created_at: string
  updated_at: string
}

interface RawApprovalRow {
  id: string
  task_id: string
  title: string
  action_type: ApprovalActionType
  payload_json: string
  summary: string
  status: ApprovalStatus
  revision_note: string | null
  created_at: string
  resolved_at: string | null
}

interface RawAuditLogRow {
  id: string
  approval_id: string | null
  actor: string
  action_type: string
  decision: string
  summary: string
  created_at: string
}

interface RawDocumentRow {
  id: string
  title: string
  doc_type: string
  file_path: string | null
  size_label: string
  created_date: string
  created_at: string
}

function mapTransaction(row: RawTransactionRow): TransactionRecord {
  return {
    id: row.id,
    txDate: row.tx_date,
    description: row.description,
    source: row.source,
    amount: row.amount,
    status: row.status,
    note: row.note,
    createdAt: row.created_at
  }
}

function mapInventory(row: RawInventoryRow): InventoryItemRecord {
  return {
    id: row.id,
    name: row.name,
    stock: row.stock,
    minStock: row.min_stock,
    unit: row.unit,
    unitPrice: row.unit_price,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    defaultOrderQty: row.default_order_qty,
    updatedAt: row.updated_at
  }
}

function mapPurchaseOrder(row: RawPurchaseOrderRow): PurchaseOrderRecord {
  return {
    id: row.id,
    poNumber: row.po_number,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    items: JSON.parse(row.items_json) as PurchaseOrderItem[],
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapApproval(row: RawApprovalRow): ApprovalQueueRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    actionType: row.action_type,
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    summary: row.summary,
    status: row.status,
    revisionNote: row.revision_note,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at
  }
}

export function getDatabaseSummary(): DatabaseSummary {
  const db = getDatabase()
  const count = (sql: string): number => (db.prepare(sql).get() as { count: number }).count

  return {
    dbPath: getDatabasePath(),
    transactions: count('SELECT COUNT(*) AS count FROM transactions'),
    discrepancies: count("SELECT COUNT(*) AS count FROM transactions WHERE status = 'discrepancy'"),
    inventory: count('SELECT COUNT(*) AS count FROM inventory_items'),
    lowStock: count('SELECT COUNT(*) AS count FROM inventory_items WHERE stock < min_stock'),
    suppliers: count('SELECT COUNT(*) AS count FROM suppliers'),
    purchaseOrders: count('SELECT COUNT(*) AS count FROM purchase_orders'),
    pendingApprovals: count(
      "SELECT COUNT(*) AS count FROM approval_queue WHERE status = 'pending_approval'"
    ),
    documents: count('SELECT COUNT(*) AS count FROM documents'),
    auditLogs: count('SELECT COUNT(*) AS count FROM audit_logs')
  }
}

export function listSuppliers(): SupplierRecord[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM suppliers ORDER BY id ASC').all() as RawSupplierRow[]
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    contactPhone: r.contact_phone,
    createdAt: r.created_at
  }))
}

export function upsertSupplier(input: {
  id?: string
  name: string
  category?: string
  contactPhone?: string | null
}): SupplierRecord {
  const db = getDatabase()
  const trimmedName = input.name.trim()
  const existing = db
    .prepare('SELECT * FROM suppliers WHERE LOWER(name) = LOWER(?) LIMIT 1')
    .get(trimmedName) as RawSupplierRow | undefined

  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      category: existing.category,
      contactPhone: existing.contact_phone,
      createdAt: existing.created_at
    }
  }

  const id = input.id?.trim() || `SUP-${randomUUID().slice(0, 6).toUpperCase()}`
  db.prepare(
    `
    INSERT INTO suppliers (id, name, category, contact_phone)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      contact_phone = COALESCE(excluded.contact_phone, suppliers.contact_phone)
  `
  ).run(id, trimmedName, input.category?.trim() || 'Bahan Baku', input.contactPhone ?? null)

  const row = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as RawSupplierRow
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    contactPhone: row.contact_phone,
    createdAt: row.created_at
  }
}

export function listTransactions(): TransactionRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare('SELECT * FROM transactions ORDER BY rowid ASC')
    .all() as RawTransactionRow[]
  return rows.map(mapTransaction)
}

export function upsertTransaction(input: UpsertTransactionInput): TransactionRecord {
  const db = getDatabase()
  const id = input.id ?? `TRX-${randomUUID().slice(0, 8).toUpperCase()}`
  db.prepare(`
    INSERT INTO transactions (id, tx_date, description, source, amount, status, note)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      tx_date = excluded.tx_date,
      description = excluded.description,
      source = excluded.source,
      amount = excluded.amount,
      status = excluded.status,
      note = excluded.note
  `).run(id, input.txDate, input.description, input.source, input.amount, input.status, input.note ?? null)

  const row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as RawTransactionRow
  return mapTransaction(row)
}

export function updateTransactionStatus(
  id: string,
  status: TransactionStatus,
  note?: string | null
): TransactionRecord | null {
  const db = getDatabase()
  const info =
    note !== undefined
      ? db.prepare('UPDATE transactions SET status = ?, note = ? WHERE id = ?').run(status, note, id)
      : db.prepare('UPDATE transactions SET status = ? WHERE id = ?').run(status, id)
  if (info.changes === 0) return null
  const row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as RawTransactionRow
  return mapTransaction(row)
}

export function listInventory(): InventoryItemRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT i.*, s.name AS supplier_name
      FROM inventory_items i
      JOIN suppliers s ON s.id = i.supplier_id
      ORDER BY i.id ASC
    `)
    .all() as RawInventoryRow[]
  return rows.map(mapInventory)
}

export function listLowStock(): InventoryItemRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT i.*, s.name AS supplier_name
      FROM inventory_items i
      JOIN suppliers s ON s.id = i.supplier_id
      WHERE i.stock < i.min_stock
      ORDER BY i.id ASC
    `)
    .all() as RawInventoryRow[]
  return rows.map(mapInventory)
}

export function upsertInventoryItem(input: {
  id: string
  name: string
  stock: number
  minStock: number
  unit: string
  unitPrice: number
  supplierId: string
  defaultOrderQty?: number
}): InventoryItemRecord {
  const db = getDatabase()
  const defaultQty =
    input.defaultOrderQty !== undefined && input.defaultOrderQty > 0
      ? input.defaultOrderQty
      : Math.max(1, Math.ceil(input.minStock - input.stock))

  db.prepare(
    `
    INSERT INTO inventory_items (
      id, name, stock, min_stock, unit, unit_price, supplier_id, default_order_qty, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      stock = excluded.stock,
      min_stock = excluded.min_stock,
      unit = excluded.unit,
      unit_price = excluded.unit_price,
      supplier_id = excluded.supplier_id,
      default_order_qty = excluded.default_order_qty,
      updated_at = datetime('now')
  `
  ).run(
    input.id,
    input.name,
    input.stock,
    input.minStock,
    input.unit,
    input.unitPrice,
    input.supplierId,
    defaultQty
  )

  const row = db
    .prepare(
      `
      SELECT i.*, s.name AS supplier_name
      FROM inventory_items i
      JOIN suppliers s ON s.id = i.supplier_id
      WHERE i.id = ?
    `
    )
    .get(input.id) as RawInventoryRow
  return mapInventory(row)
}

export function updateInventoryStock(id: string, stock: number): InventoryItemRecord | null {
  const db = getDatabase()
  const info = db
    .prepare("UPDATE inventory_items SET stock = ?, updated_at = datetime('now') WHERE id = ?")
    .run(stock, id)
  if (info.changes === 0) return null
  const row = db
    .prepare(`
      SELECT i.*, s.name AS supplier_name
      FROM inventory_items i
      JOIN suppliers s ON s.id = i.supplier_id
      WHERE i.id = ?
    `)
    .get(id) as RawInventoryRow
  return mapInventory(row)
}

export function listPurchaseOrders(): PurchaseOrderRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT p.*, s.name AS supplier_name
      FROM purchase_orders p
      JOIN suppliers s ON s.id = p.supplier_id
      ORDER BY p.created_at DESC
    `)
    .all() as RawPurchaseOrderRow[]
  return rows.map(mapPurchaseOrder)
}

export function createPurchaseOrder(input: CreatePurchaseOrderInput): PurchaseOrderRecord {
  const db = getDatabase()
  const id = `PO-${randomUUID().slice(0, 8).toUpperCase()}`
  const totalAmount = input.items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0)
  const status = input.status ?? 'draft'

  db.prepare(`
    INSERT INTO purchase_orders (id, po_number, supplier_id, items_json, total_amount, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, input.poNumber, input.supplierId, JSON.stringify(input.items), totalAmount, status)

  const row = db
    .prepare(`
      SELECT p.*, s.name AS supplier_name
      FROM purchase_orders p
      JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.id = ?
    `)
    .get(id) as RawPurchaseOrderRow
  return mapPurchaseOrder(row)
}

export function updatePurchaseOrderStatus(
  id: string,
  status: PurchaseOrderStatus
): PurchaseOrderRecord | null {
  const db = getDatabase()
  const info = db
    .prepare("UPDATE purchase_orders SET status = ?, updated_at = datetime('now') WHERE id = ?")
    .run(status, id)
  if (info.changes === 0) return null
  const row = db
    .prepare(`
      SELECT p.*, s.name AS supplier_name
      FROM purchase_orders p
      JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.id = ?
    `)
    .get(id) as RawPurchaseOrderRow
  return mapPurchaseOrder(row)
}

export function listApprovals(status?: ApprovalStatus): ApprovalQueueRecord[] {
  const db = getDatabase()
  const rows = status
    ? (db
        .prepare('SELECT * FROM approval_queue WHERE status = ? ORDER BY created_at DESC')
        .all(status) as RawApprovalRow[])
    : (db
        .prepare('SELECT * FROM approval_queue ORDER BY created_at DESC')
        .all() as RawApprovalRow[])
  return rows.map(mapApproval)
}

export function isReadOnly() {
  return !!getDatabase().prepare("SELECT 1 FROM approval_settings WHERE mode='read_only'").get()
}

export function requireWritable() {
  if (isReadOnly()) throw new Error('Mode baca saja aktif.')
}

export function enqueueApproval(input: EnqueueApprovalInput): ApprovalQueueRecord {
  requireWritable()
  const db = getDatabase()
  const id = `APR-${randomUUID().slice(0, 8).toUpperCase()}`
  db.prepare(`
    INSERT INTO approval_queue (id, task_id, title, action_type, payload_json, summary, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending_approval')
  `).run(id, input.taskId, input.title, input.actionType, JSON.stringify(input.payload), input.summary)

  const row = db.prepare('SELECT * FROM approval_queue WHERE id = ?').get(id) as RawApprovalRow
  return mapApproval(row)
}

export function listAuditLogs(limit = 50): AuditLogRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(limit) as RawAuditLogRow[]
  return rows.map((r) => ({
    id: r.id,
    approvalId: r.approval_id,
    actor: r.actor,
    actionType: r.action_type,
    decision: r.decision,
    summary: r.summary,
    createdAt: r.created_at
  }))
}

export function appendAuditLog(input: AppendAuditLogInput): AuditLogRecord {
  const db = getDatabase()
  const id = `AUD-${randomUUID().slice(0, 8).toUpperCase()}`
  db.prepare(`
    INSERT INTO audit_logs (id, approval_id, actor, action_type, decision, summary)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.approvalId ?? null,
    input.actor ?? 'owner',
    input.actionType,
    input.decision,
    input.summary
  )

  const row = db.prepare('SELECT * FROM audit_logs WHERE id = ?').get(id) as RawAuditLogRow
  return {
    id: row.id,
    approvalId: row.approval_id,
    actor: row.actor,
    actionType: row.action_type,
    decision: row.decision,
    summary: row.summary,
    createdAt: row.created_at
  }
}

export function listDocuments(): DocumentRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare('SELECT * FROM documents ORDER BY created_at DESC, rowid DESC')
    .all() as RawDocumentRow[]
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    docType: r.doc_type,
    filePath: r.file_path,
    sizeLabel: r.size_label,
    createdDate: r.created_date,
    createdAt: r.created_at
  }))
}

export function addDocument(input: AddDocumentInput): DocumentRecord {
  const db = getDatabase()
  const id = input.id ?? `DOC-${randomUUID().slice(0, 8).toUpperCase()}`
  db.prepare(`
    INSERT INTO documents (id, title, doc_type, file_path, size_label, created_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, input.title, input.docType, input.filePath ?? null, input.sizeLabel, input.createdDate)

  const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as RawDocumentRow
  return {
    id: row.id,
    title: row.title,
    docType: row.doc_type,
    filePath: row.file_path,
    sizeLabel: row.size_label,
    createdDate: row.created_date,
    createdAt: row.created_at
  }
}

interface RawBusinessProfileRow {
  business_name: string
  business_type: string
  payment_methods_json: string
  inventory_notes: string
  avatar_data_url: string | null
  created_at: string
  updated_at: string
}

export function getBusinessProfile(): BusinessProfileRecord | null {
  const db = getDatabase()
  const row = db
    .prepare('SELECT * FROM business_profile WHERE id = 1')
    .get() as RawBusinessProfileRow | undefined
  if (!row) return null
  let paymentMethods: string[] = []
  try {
    const parsed = JSON.parse(row.payment_methods_json)
    if (Array.isArray(parsed)) {
      paymentMethods = parsed.filter((v): v is string => typeof v === 'string')
    }
  } catch {
    paymentMethods = []
  }
  return {
    businessName: row.business_name,
    businessType: row.business_type,
    paymentMethods,
    inventoryNotes: row.inventory_notes,
    avatarDataUrl: row.avatar_data_url ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function saveBusinessProfile(input: SaveBusinessProfileInput): BusinessProfileRecord {
  const db = getDatabase()
  const businessName = input.businessName.trim() || 'Usaha Saya'
  const businessType = input.businessType.trim() || 'Lainnya'
  const paymentMethods = Array.isArray(input.paymentMethods)
    ? input.paymentMethods.map((v) => v.trim()).filter(Boolean)
    : []
  const inventoryNotes = (input.inventoryNotes ?? '').trim()
  const hasAvatarField = Object.prototype.hasOwnProperty.call(input, 'avatarDataUrl')
  const nextAvatar =
    typeof input.avatarDataUrl === 'string' && input.avatarDataUrl.startsWith('data:image/')
      ? input.avatarDataUrl
      : null

  db.prepare(`
    INSERT INTO business_profile (
      id, business_name, business_type, payment_methods_json, inventory_notes, avatar_data_url
    ) VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      business_name = excluded.business_name,
      business_type = excluded.business_type,
      payment_methods_json = excluded.payment_methods_json,
      inventory_notes = excluded.inventory_notes,
      avatar_data_url = CASE
        WHEN ? = 1 THEN excluded.avatar_data_url
        ELSE business_profile.avatar_data_url
      END,
      updated_at = datetime('now')
  `).run(
    businessName,
    businessType,
    JSON.stringify(paymentMethods),
    inventoryNotes,
    nextAvatar,
    hasAvatarField ? 1 : 0
  )

  return getBusinessProfile()!
}

export function resetDemoDatabase(): DatabaseSummary {
  const db = getDatabase()
  runResetDemoData(db)
  return getDatabaseSummary()
}
