import { contextBridge, ipcRenderer } from 'electron'
import type {
  AddDocumentInput,
  AppendAuditLogInput,
  ApprovalStatus,
  CreatePurchaseOrderInput,
  EnqueueApprovalInput,
  PurchaseOrderStatus,
  TransactionStatus,
  UpsertTransactionInput
} from '@shared/db'
import { IPC_CHANNELS, type AstrolabeApi } from '@shared/ipc'

const astrolabeApi: AstrolabeApi = {
  agent: {
    listModels: () => ipcRenderer.invoke(IPC_CHANNELS.AGENT_MODELS),
    prompt: (request) => ipcRenderer.invoke(IPC_CHANNELS.AGENT_PROMPT, request),
    subscribe: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, data: Parameters<typeof callback>[0]) =>
        callback(data)
      ipcRenderer.on(IPC_CHANNELS.AGENT_EVENT, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.AGENT_EVENT, listener)
    }
  },
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_INFO),
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.APP_PING),
  minimizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  toggleMaximizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MAXIMIZE),
  closeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
  db: {
    getSummary: () => ipcRenderer.invoke(IPC_CHANNELS.DB_GET_SUMMARY),
    listTransactions: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_TRANSACTIONS),
    upsertTransaction: (input: UpsertTransactionInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_UPSERT_TRANSACTION, input),
    updateTransactionStatus: (id: string, status: TransactionStatus, note?: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_UPDATE_TRANSACTION_STATUS, id, status, note),
    listInventory: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_INVENTORY),
    listLowStock: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_LOW_STOCK),
    updateInventoryStock: (id: string, stock: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_UPDATE_INVENTORY_STOCK, id, stock),
    listSuppliers: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_SUPPLIERS),
    listPurchaseOrders: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_PURCHASE_ORDERS),
    createPurchaseOrder: (input: CreatePurchaseOrderInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_CREATE_PURCHASE_ORDER, input),
    updatePurchaseOrderStatus: (id: string, status: PurchaseOrderStatus) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_UPDATE_PURCHASE_ORDER_STATUS, id, status),
    listApprovals: (status?: ApprovalStatus) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_APPROVALS, status),
    enqueueApproval: (input: EnqueueApprovalInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_ENQUEUE_APPROVAL, input),
    resolveApproval: (
      id: string,
      decision: Exclude<ApprovalStatus, 'pending_approval'>,
      revisionNote?: string | null
    ) => ipcRenderer.invoke(IPC_CHANNELS.DB_RESOLVE_APPROVAL, id, decision, revisionNote),
    listAuditLogs: (limit?: number) => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_AUDIT_LOGS, limit),
    appendAuditLog: (input: AppendAuditLogInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_APPEND_AUDIT_LOG, input),
    listDocuments: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_DOCUMENTS),
    addDocument: (input: AddDocumentInput) => ipcRenderer.invoke(IPC_CHANNELS.DB_ADD_DOCUMENT, input),
    resetDemoData: () => ipcRenderer.invoke(IPC_CHANNELS.DB_RESET_DEMO)
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('astrolabe', astrolabeApi)
}
