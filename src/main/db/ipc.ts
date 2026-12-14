import { approvalMode, decide, preview } from './approval'
import { dialog, ipcMain } from 'electron'
import type { ApprovalStatus } from '@shared/db'
import { IPC_CHANNELS } from '@shared/ipc'
import * as repo from './repository'

export function registerDatabaseIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.HITL_MODE, (_e, value) => approvalMode(value))
  ipcMain.handle(IPC_CHANNELS.DB_GET_SUMMARY, () => repo.getDatabaseSummary())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_TRANSACTIONS, () => repo.listTransactions())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_INVENTORY, () => repo.listInventory())
  ipcMain.handle(IPC_CHANNELS.DB_LIST_LOW_STOCK, () => repo.listLowStock())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_SUPPLIERS, () => repo.listSuppliers())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_PURCHASE_ORDERS, () => repo.listPurchaseOrders())

  ipcMain.handle(IPC_CHANNELS.DB_LIST_APPROVALS, (_e, status?: ApprovalStatus) =>
    repo.listApprovals(status).map((entry) => {
      if (entry.status !== 'pending_approval') return entry
      try {
        return preview(entry)
      } catch {
        return { ...entry, lines: ['Draf tidak valid. Tolak atau minta revisi.'] }
      }
    })
  )
  ipcMain.handle(IPC_CHANNELS.DB_RESOLVE_APPROVAL, (_e, id, decision, note, edits) =>
    decide(id, decision, note, edits)
  )

  ipcMain.handle(IPC_CHANNELS.DB_LIST_AUDIT_LOGS, (_e, limit?: number) => repo.listAuditLogs(limit))

  ipcMain.handle(IPC_CHANNELS.DB_LIST_DOCUMENTS, () => repo.listDocuments())

  ipcMain.handle(IPC_CHANNELS.DB_GET_PROFILE, () => repo.getBusinessProfile())
  ipcMain.handle(IPC_CHANNELS.DB_SAVE_PROFILE, (_e, input) => repo.saveBusinessProfile(input))

  ipcMain.handle(IPC_CHANNELS.DB_RESET_DEMO, async () => {
    repo.requireWritable()
    const { response } = await dialog.showMessageBox({
      message: 'Hapus seluruh data dan riwayat lokal untuk memulai workspace kosong?',
      buttons: ['Batal', 'Setujui'],
      defaultId: 0,
      cancelId: 0
    })
    if (response !== 1) return repo.getDatabaseSummary()
    repo.requireWritable()
    return repo.resetDemoDatabase()
  })
}
