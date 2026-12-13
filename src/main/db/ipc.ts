import { ipcMain } from 'electron'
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
import { IPC_CHANNELS } from '@shared/ipc'
import * as repo from './repository'

export function registerDatabaseIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.DB_GET_SUMMARY, () => repo.getDatabaseSummary())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_TRANSACTIONS, () => repo.listTransactions())
  ipcMain.handle(IPC_CHANNELS.DB_UPSERT_TRANSACTION, (_e, input: UpsertTransactionInput) =>
    repo.upsertTransaction(input)
  )
  ipcMain.handle(
    IPC_CHANNELS.DB_UPDATE_TRANSACTION_STATUS,
    (_e, id: string, status: TransactionStatus, note?: string | null) =>
      repo.updateTransactionStatus(id, status, note)
  )

  ipcMain.handle(IPC_CHANNELS.DB_LIST_INVENTORY, () => repo.listInventory())
  ipcMain.handle(IPC_CHANNELS.DB_LIST_LOW_STOCK, () => repo.listLowStock())
  ipcMain.handle(IPC_CHANNELS.DB_UPDATE_INVENTORY_STOCK, (_e, id: string, stock: number) =>
    repo.updateInventoryStock(id, stock)
  )

  ipcMain.handle(IPC_CHANNELS.DB_LIST_SUPPLIERS, () => repo.listSuppliers())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_PURCHASE_ORDERS, () => repo.listPurchaseOrders())
  ipcMain.handle(IPC_CHANNELS.DB_CREATE_PURCHASE_ORDER, (_e, input: CreatePurchaseOrderInput) =>
    repo.createPurchaseOrder(input)
  )
  ipcMain.handle(
    IPC_CHANNELS.DB_UPDATE_PURCHASE_ORDER_STATUS,
    (_e, id: string, status: PurchaseOrderStatus) => repo.updatePurchaseOrderStatus(id, status)
  )

  ipcMain.handle(IPC_CHANNELS.DB_LIST_APPROVALS, (_e, status?: ApprovalStatus) =>
    repo.listApprovals(status)
  )
  ipcMain.handle(IPC_CHANNELS.DB_ENQUEUE_APPROVAL, (_e, input: EnqueueApprovalInput) =>
    repo.enqueueApproval(input)
  )
  ipcMain.handle(
    IPC_CHANNELS.DB_RESOLVE_APPROVAL,
    (
      _e,
      id: string,
      decision: Exclude<ApprovalStatus, 'pending_approval'>,
      revisionNote?: string | null
    ) => repo.resolveApproval(id, decision, revisionNote)
  )

  ipcMain.handle(IPC_CHANNELS.DB_LIST_AUDIT_LOGS, (_e, limit?: number) => repo.listAuditLogs(limit))
  ipcMain.handle(IPC_CHANNELS.DB_APPEND_AUDIT_LOG, (_e, input: AppendAuditLogInput) =>
    repo.appendAuditLog(input)
  )

  ipcMain.handle(IPC_CHANNELS.DB_LIST_DOCUMENTS, () => repo.listDocuments())
  ipcMain.handle(IPC_CHANNELS.DB_ADD_DOCUMENT, (_e, input: AddDocumentInput) =>
    repo.addDocument(input)
  )

  ipcMain.handle(IPC_CHANNELS.DB_RESET_DEMO, () => repo.resetDemoDatabase())
}
