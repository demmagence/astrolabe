import { contextBridge, ipcRenderer } from 'electron'
import type { ApprovalStatus } from '@shared/db'
import { IPC_CHANNELS, type AstrolabeApi } from '@shared/ipc'

const astrolabeApi: AstrolabeApi = {
  agent: {
    listModels: () => ipcRenderer.invoke(IPC_CHANNELS.AGENT_MODELS),
    prompt: (request) => ipcRenderer.invoke(IPC_CHANNELS.AGENT_PROMPT, request),
    generateTitle: (request) => ipcRenderer.invoke(IPC_CHANNELS.AGENT_TITLE, request),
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
  files: {
    pickCsv: () => ipcRenderer.invoke(IPC_CHANNELS.FILES_PICK_CSV),
    openPath: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.FILES_OPEN_PATH, filePath)
  },
  db: {
    mode: (value) => ipcRenderer.invoke(IPC_CHANNELS.HITL_MODE, value),
    getSummary: () => ipcRenderer.invoke(IPC_CHANNELS.DB_GET_SUMMARY),
    listTransactions: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_TRANSACTIONS),
    listInventory: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_INVENTORY),
    listLowStock: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_LOW_STOCK),
    listSuppliers: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_SUPPLIERS),
    listPurchaseOrders: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_PURCHASE_ORDERS),
    listApprovals: (status?: ApprovalStatus) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_APPROVALS, status),
    resolveApproval: (
      id: string,
      decision: Exclude<ApprovalStatus, 'pending_approval'>,
      revisionNote?: string | null,
      quantities?: Record<string, number>
    ) =>
      ipcRenderer.invoke(IPC_CHANNELS.DB_RESOLVE_APPROVAL, id, decision, revisionNote, quantities),
    listAuditLogs: (limit?: number) => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_AUDIT_LOGS, limit),
    listDocuments: () => ipcRenderer.invoke(IPC_CHANNELS.DB_LIST_DOCUMENTS),
    resetDemoData: () => ipcRenderer.invoke(IPC_CHANNELS.DB_RESET_DEMO),
    getBusinessProfile: () => ipcRenderer.invoke(IPC_CHANNELS.DB_GET_PROFILE),
    saveBusinessProfile: (input) => ipcRenderer.invoke(IPC_CHANNELS.DB_SAVE_PROFILE, input)
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('astrolabe', astrolabeApi)
}
