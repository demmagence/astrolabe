import type {
  AddDocumentInput,
  AppendAuditLogInput,
  ApprovalQueueRecord,
  ApprovalStatus,
  AuditLogRecord,
  CreatePurchaseOrderInput,
  DatabaseSummary,
  DocumentRecord,
  EnqueueApprovalInput,
  InventoryItemRecord,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  SupplierRecord,
  TransactionRecord,
  TransactionStatus,
  UpsertTransactionInput
} from './db'

export const AVAILABLE_MODELS = [
  'DeepSeek V4.1 Flash',
  'MiniMax M3.1 Flash',
  'GLM-5.3 Flash',
  'Nemotron 3.5 Super VL',
  'MiMo-V2.6 Flash'
] as const

export type AstrolabeModelId = (typeof AVAILABLE_MODELS)[number]

export interface AgentModel {
  id: AstrolabeModelId
  label: AstrolabeModelId
}

export interface AgentRequest {
  model: AstrolabeModelId
  prompt: string
}

export type AgentEvent =
  | { type: 'token'; text: string }
  | { type: 'tool_call_start'; id: string; title: string }
  | { type: 'tool_call_result'; id: string; success: boolean; summary?: string; ms?: number }
  | { type: 'approval_required'; id: string; approvalId?: string }
  | { type: 'done' }
  | { type: 'error'; message: string; localStock?: string }

export type HitlMode = 'ask' | 'read_only'

export const IPC_CHANNELS = {
  AGENT_MODELS: 'astrolabe:agent:models',
  AGENT_PROMPT: 'astrolabe:agent:prompt',
  AGENT_EVENT: 'astrolabe:agent:event',
  APP_INFO: 'astrolabe:app:info',
  APP_PING: 'astrolabe:app:ping',
  WINDOW_MINIMIZE: 'astrolabe:window:minimize',
  WINDOW_MAXIMIZE: 'astrolabe:window:maximize',
  WINDOW_CLOSE: 'astrolabe:window:close',

  DB_GET_SUMMARY: 'astrolabe:db:summary',
  DB_LIST_TRANSACTIONS: 'astrolabe:db:transactions:list',
  DB_UPSERT_TRANSACTION: 'astrolabe:db:transactions:upsert',
  DB_UPDATE_TRANSACTION_STATUS: 'astrolabe:db:transactions:update-status',
  DB_LIST_INVENTORY: 'astrolabe:db:inventory:list',
  DB_LIST_LOW_STOCK: 'astrolabe:db:inventory:low-stock',
  DB_UPDATE_INVENTORY_STOCK: 'astrolabe:db:inventory:update-stock',
  DB_LIST_SUPPLIERS: 'astrolabe:db:suppliers:list',
  DB_LIST_PURCHASE_ORDERS: 'astrolabe:db:po:list',
  DB_CREATE_PURCHASE_ORDER: 'astrolabe:db:po:create',
  DB_UPDATE_PURCHASE_ORDER_STATUS: 'astrolabe:db:po:update-status',
  DB_LIST_APPROVALS: 'astrolabe:db:approvals:list',
  DB_ENQUEUE_APPROVAL: 'astrolabe:db:approvals:enqueue',
  DB_RESOLVE_APPROVAL: 'astrolabe:db:approvals:resolve',
  DB_LIST_AUDIT_LOGS: 'astrolabe:db:audit:list',
  DB_APPEND_AUDIT_LOG: 'astrolabe:db:audit:append',
  DB_LIST_DOCUMENTS: 'astrolabe:db:documents:list',
  DB_ADD_DOCUMENT: 'astrolabe:db:documents:add',
  DB_RESET_DEMO: 'astrolabe:db:reset-demo'
} as const

export interface AstrolabeAppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
  arch: string
  isPackaged: boolean
  userDataPath: string
}

export interface AstrolabePingResult {
  ok: true
  timestamp: number
}

export interface AstrolabeDbApi {
  getSummary: () => Promise<DatabaseSummary>
  listTransactions: () => Promise<TransactionRecord[]>
  upsertTransaction: (input: UpsertTransactionInput) => Promise<TransactionRecord>
  updateTransactionStatus: (
    id: string,
    status: TransactionStatus,
    note?: string | null
  ) => Promise<TransactionRecord | null>
  listInventory: () => Promise<InventoryItemRecord[]>
  listLowStock: () => Promise<InventoryItemRecord[]>
  updateInventoryStock: (id: string, stock: number) => Promise<InventoryItemRecord | null>
  listSuppliers: () => Promise<SupplierRecord[]>
  listPurchaseOrders: () => Promise<PurchaseOrderRecord[]>
  createPurchaseOrder: (input: CreatePurchaseOrderInput) => Promise<PurchaseOrderRecord>
  updatePurchaseOrderStatus: (
    id: string,
    status: PurchaseOrderStatus
  ) => Promise<PurchaseOrderRecord | null>
  listApprovals: (status?: ApprovalStatus) => Promise<ApprovalQueueRecord[]>
  enqueueApproval: (input: EnqueueApprovalInput) => Promise<ApprovalQueueRecord>
  resolveApproval: (
    id: string,
    decision: Exclude<ApprovalStatus, 'pending_approval'>,
    revisionNote?: string | null
  ) => Promise<ApprovalQueueRecord | null>
  listAuditLogs: (limit?: number) => Promise<AuditLogRecord[]>
  appendAuditLog: (input: AppendAuditLogInput) => Promise<AuditLogRecord>
  listDocuments: () => Promise<DocumentRecord[]>
  addDocument: (input: AddDocumentInput) => Promise<DocumentRecord>
  resetDemoData: () => Promise<DatabaseSummary>
}

export interface AstrolabeApi {
  agent: {
    listModels: () => Promise<AgentModel[]>
    prompt: (request: AgentRequest) => Promise<void>
    subscribe: (callback: (event: AgentEvent) => void) => () => void
  }
  getAppInfo: () => Promise<AstrolabeAppInfo>
  ping: () => Promise<AstrolabePingResult>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  closeWindow: () => Promise<void>
  db: AstrolabeDbApi
}
