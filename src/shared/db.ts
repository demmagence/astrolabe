export type TransactionStatus = 'matched' | 'discrepancy'
export type PurchaseOrderStatus = 'draft' | 'approved' | 'rejected'
export type ApprovalActionType =
  | 'reconciliation'
  | 'purchase_order'
  | 'export_pdf'
  | 'record_transactions'
export type ApprovalStatus =
  | 'pending_approval'
  | 'approved'
  | 'revision_requested'
  | 'rejected'

export interface SupplierRecord {
  id: string
  name: string
  category: string
  contactPhone: string | null
  createdAt: string
}

export interface TransactionRecord {
  id: string
  txDate: string
  description: string
  source: string
  amount: number
  status: TransactionStatus
  note: string | null
  createdAt: string
}

export interface UpsertTransactionInput {
  id?: string
  txDate: string
  description: string
  source: string
  amount: number
  status: TransactionStatus
  note?: string | null
}

export interface InventoryItemRecord {
  id: string
  name: string
  stock: number
  minStock: number
  unit: string
  unitPrice: number
  supplierId: string
  supplierName: string
  defaultOrderQty: number
  updatedAt: string
}

export interface PurchaseOrderItem {
  skuId: string
  name: string
  unit: string
  qty: number
  unitPrice: number
}

export interface PurchaseOrderRecord {
  id: string
  poNumber: string
  supplierId: string
  supplierName: string
  items: PurchaseOrderItem[]
  totalAmount: number
  status: PurchaseOrderStatus
  createdAt: string
  updatedAt: string
}

export interface CreatePurchaseOrderInput {
  poNumber: string
  supplierId: string
  items: PurchaseOrderItem[]
  status?: PurchaseOrderStatus
}

export interface ApprovalQueueRecord {
  orders?: Array<CreatePurchaseOrderInput & { supplierName:string }>
  lines?: string[]
  id: string
  taskId: string
  title: string
  actionType: ApprovalActionType
  payload: Record<string, unknown>
  summary: string
  status: ApprovalStatus
  revisionNote: string | null
  createdAt: string
  resolvedAt: string | null
}

export interface EnqueueApprovalInput {
  taskId: string
  title: string
  actionType: ApprovalActionType
  payload: Record<string, unknown>
  summary: string
}

export interface AuditLogRecord {
  id: string
  approvalId: string | null
  actor: string
  actionType: string
  decision: string
  summary: string
  createdAt: string
}

export interface AppendAuditLogInput {
  approvalId?: string | null
  actor?: string
  actionType: string
  decision: string
  summary: string
}

export interface DocumentRecord {
  id: string
  title: string
  docType: string
  filePath: string | null
  sizeLabel: string
  createdDate: string
  createdAt: string
}

export interface AddDocumentInput {
  id?: string
  title: string
  docType: string
  filePath?: string | null
  sizeLabel: string
  createdDate: string
}

export interface DatabaseSummary {
  dbPath: string
  transactions: number
  discrepancies: number
  inventory: number
  lowStock: number
  suppliers: number
  purchaseOrders: number
  pendingApprovals: number
  documents: number
  auditLogs: number
}

export interface BusinessProfileRecord {
  businessName: string
  businessType: string
  paymentMethods: string[]
  inventoryNotes: string
  avatarDataUrl?: string | null
  createdAt: string
  updatedAt: string
}

export interface SaveBusinessProfileInput {
  businessName: string
  businessType: string
  paymentMethods: string[]
  inventoryNotes: string
  avatarDataUrl?: string | null
}
