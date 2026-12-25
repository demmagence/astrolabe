import type {
  ApprovalQueueRecord,
  ApprovalStatus,
  AuditLogRecord,
  BusinessProfileRecord,
  DatabaseSummary,
  DocumentRecord,
  InventoryItemRecord,
  PurchaseOrderRecord,
  SaveBusinessProfileInput,
  SupplierRecord,
  TransactionRecord
} from './db'

export type ModelBrand =
  | 'deepseek'
  | 'nvidia'
  | 'xiaomi'
  | 'minimax'
  | 'zhipu'
  | 'tencent'
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'qwen'
  | 'meta'
  | 'moonshot'
  | 'astrolabe'

export type AstrolabeModelId = string

export interface AgentModel {
  id: string
  label: string
  brand: ModelBrand
}

export const ASTROLABE_AUTO_MODEL_ID = 'astrolabe-auto'

export const DEFAULT_MODELS: AgentModel[] = [
  { id: ASTROLABE_AUTO_MODEL_ID, label: 'Astrolabe Auto', brand: 'astrolabe' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', brand: 'google' },
  { id: 'openai/gpt-oss-120b', label: 'GPT OSS 120B', brand: 'openai' },
  { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', brand: 'qwen' }
]

export const AVAILABLE_MODELS = DEFAULT_MODELS.map((item) => item.id)

export interface AgentHistoryMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AgentRequest {
  model: AstrolabeModelId
  prompt: string
  history?: AgentHistoryMessage[]
}

export interface AgentTitleRequest {
  model: AstrolabeModelId
  prompt: string
  assistantReply?: string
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
  AGENT_TITLE: 'astrolabe:agent:title',
  AGENT_EVENT: 'astrolabe:agent:event',
  APP_INFO: 'astrolabe:app:info',
  APP_PING: 'astrolabe:app:ping',
  WINDOW_MINIMIZE: 'astrolabe:window:minimize',
  WINDOW_MAXIMIZE: 'astrolabe:window:maximize',
  WINDOW_CLOSE: 'astrolabe:window:close',
  FILES_PICK_CSV: 'astrolabe:files:pick-csv',
  FILES_OPEN_PATH: 'astrolabe:files:open-path',

  HITL_MODE: 'astrolabe:hitl:mode',
  DB_GET_SUMMARY: 'astrolabe:db:summary',
  DB_LIST_TRANSACTIONS: 'astrolabe:db:transactions:list',
  DB_LIST_INVENTORY: 'astrolabe:db:inventory:list',
  DB_LIST_LOW_STOCK: 'astrolabe:db:inventory:low-stock',
  DB_LIST_SUPPLIERS: 'astrolabe:db:suppliers:list',
  DB_LIST_PURCHASE_ORDERS: 'astrolabe:db:po:list',
  DB_LIST_APPROVALS: 'astrolabe:db:approvals:list',
  DB_RESOLVE_APPROVAL: 'astrolabe:db:approvals:resolve',
  DB_LIST_AUDIT_LOGS: 'astrolabe:db:audit:list',
  DB_LIST_DOCUMENTS: 'astrolabe:db:documents:list',
  DB_RESET_DEMO: 'astrolabe:db:reset-demo',
  DB_GET_PROFILE: 'astrolabe:db:profile:get',
  DB_SAVE_PROFILE: 'astrolabe:db:profile:save'
} as const

export interface AstrolabeAppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
  arch: string
  isPackaged: boolean
  userDataPath: string
  documentsPath?: string
}

export interface AstrolabePingResult {
  ok: true
  timestamp: number
}

export interface AstrolabeDbApi {
  mode: (value?: HitlMode) => Promise<HitlMode>
  getSummary: () => Promise<DatabaseSummary>
  listTransactions: () => Promise<TransactionRecord[]>
  listInventory: () => Promise<InventoryItemRecord[]>
  listLowStock: () => Promise<InventoryItemRecord[]>
  listSuppliers: () => Promise<SupplierRecord[]>
  listPurchaseOrders: () => Promise<PurchaseOrderRecord[]>
  listApprovals: (status?: ApprovalStatus) => Promise<ApprovalQueueRecord[]>
  resolveApproval: (
    id: string,
    decision: Exclude<ApprovalStatus, 'pending_approval'>,
    revisionNote?: string | null,
    quantities?: Record<string, number>
  ) => Promise<ApprovalQueueRecord | null>
  listAuditLogs: (limit?: number) => Promise<AuditLogRecord[]>
  listDocuments: () => Promise<DocumentRecord[]>
  resetDemoData: () => Promise<DatabaseSummary>
  getBusinessProfile: () => Promise<BusinessProfileRecord | null>
  saveBusinessProfile: (input: SaveBusinessProfileInput) => Promise<BusinessProfileRecord>
}

export interface PickedCsvFile {
  name: string
  path: string
  sizeLabel: string
  content: string
  truncated?: boolean
}

export interface OpenFileResult {
  ok: boolean
  error?: string
}

export interface AstrolabeFilesApi {
  pickCsv: () => Promise<PickedCsvFile | null>
  openPath: (filePath: string) => Promise<OpenFileResult>
}

export interface AstrolabeApi {
  agent: {
    listModels: () => Promise<AgentModel[]>
    prompt: (request: AgentRequest) => Promise<void>
    generateTitle: (request: AgentTitleRequest) => Promise<string | null>
    subscribe: (callback: (event: AgentEvent) => void) => () => void
  }
  getAppInfo: () => Promise<AstrolabeAppInfo>
  ping: () => Promise<AstrolabePingResult>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  closeWindow: () => Promise<void>
  files: AstrolabeFilesApi
  db: AstrolabeDbApi
}
