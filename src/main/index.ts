import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync
} from 'fs'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import {
  IPC_CHANNELS,
  type AstrolabeAppInfo,
  type AstrolabePingResult,
  type OpenFileResult,
  type PickedCsvFile
} from '@shared/ipc'
import { closeDatabase, initDatabase } from './db/database'
import { approvalMode, decide } from './db/approval'
import { registerDatabaseIpcHandlers } from './db/ipc'
import { registerAgent } from './agent/runtime'
import { reconcile } from './agent/reconcile'
import {
  getDatabaseSummary,
  listApprovals,
  listAuditLogs,
  listDocuments,
  listInventory,
  listLowStock,
  listPurchaseOrders,
  resetDemoDatabase
} from './db/repository'

function logStartup(step: string): void {
  try {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    appendFileSync(
      join(dir, 'startup.log'),
      `[${new Date().toISOString()}] ${step}\n`,
      'utf8'
    )
  } catch {
    // ignore logging failure
  }
}

function resolveAppIcon() {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'app.asar.unpacked', 'resources', 'icon.png')
    : join(__dirname, '../../resources/icon.png')
  return nativeImage.createFromPath(iconPath)
}

function createMainWindow(): BrowserWindow {
  const icon = resolveAppIcon()

  const mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: true,
    title: 'Astrolabe',
    backgroundColor: '#141210',
    autoHideMenuBar: true,
    icon: icon.isEmpty() ? undefined : icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    logStartup(`did-fail-load: ${errorCode} ${errorDescription}`)
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  logStartup('window-created')
  return mainWindow
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.APP_INFO, (): AstrolabeAppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      isPackaged: app.isPackaged,
      userDataPath: app.getPath('userData')
    }
  })

  ipcMain.handle(IPC_CHANNELS.APP_PING, (): AstrolabePingResult => {
    return {
      ok: true,
      timestamp: Date.now()
    }
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_MAXIMIZE, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) {
      win.unmaximize()
    } else {
      win.maximize()
    }
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle(IPC_CHANNELS.FILES_PICK_CSV, async (event): Promise<PickedCsvFile | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Impor File CSV / Mutasi Bank',
      properties: ['openFile'],
      filters: [
        { name: 'CSV & Mutasi', extensions: ['csv', 'txt'] },
        { name: 'Semua File', extensions: ['*'] }
      ]
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    const filePath = result.filePaths[0]
    const stats = statSync(filePath)
    const bytes = stats.size
    const sizeLabel =
      bytes < 1024
        ? `${bytes} B`
        : bytes < 1024 * 1024
          ? `${Math.max(1, Math.round(bytes / 1024))} KB`
          : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    const content = readFileSync(filePath, 'utf8').slice(0, 16000)

    return {
      name: basename(filePath),
      path: filePath,
      sizeLabel,
      content
    }
  })

  ipcMain.handle(
    IPC_CHANNELS.FILES_OPEN_PATH,
    async (_event, filePath: unknown): Promise<OpenFileResult> => {
      if (typeof filePath !== 'string' || !filePath.trim()) {
        return { ok: false, error: 'Lokasi file lokal belum tersedia.' }
      }
      if (!existsSync(filePath)) {
        return { ok: false, error: 'File tidak ditemukan di lokasi penyimpanan lokal.' }
      }
      const errorMessage = await shell.openPath(filePath)
      if (errorMessage) {
        return { ok: false, error: errorMessage }
      }
      return { ok: true }
    }
  )

  registerDatabaseIpcHandlers()
  registerAgent()
}

const isVerifyDbMode = process.argv.includes('--verify-db')
const isVerifyQaMode = process.argv.includes('--verify-qa')

async function runQaVerification(): Promise<void> {
  const qaDir = mkdtempSync(join(tmpdir(), 'astrolabe-qa-'))
  const qaDocsDir = join(qaDir, 'docs')
  mkdirSync(qaDocsDir, { recursive: true })
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`QA assertion failed: ${msg}`)
  }

  try {
    app.setPath('documents', qaDocsDir)
    initDatabase(join(qaDir, 'qa.sqlite'))

    const baseline = getDatabaseSummary()
    assert(baseline.transactions === 5 && baseline.discrepancies === 2, 'baseline transactions')
    assert(baseline.inventory === 4 && baseline.lowStock === 2, 'baseline inventory')
    assert(baseline.purchaseOrders === 1 && baseline.pendingApprovals === 2, 'baseline PO/approvals')
    assert(baseline.documents === 1 && baseline.auditLogs === 1, 'baseline docs/audit')

    // Scenario 1A: CSV reconciliation tool check
    const csvExact = [
      'tanggal,nominal,id_transaksi',
      '12 Des,6850000,TRX-101',
      '12 Des,7420000,TRX-102',
      '12 Des,485000,TRX-103'
    ].join('\n')
    const recExact = reconcile(csvExact)
    assert(recExact.matched === 3 && recExact.discrepancies === 0, 'reconcile exact CSV')

    const csvMissing = [
      'tanggal,nominal,id_transaksi',
      '12 Des,6850000,TRX-101',
      '12 Des,7420000,TRX-102'
    ].join('\n')
    const recMissing = reconcile(csvMissing)
    assert(recMissing.matched === 2 && recMissing.discrepancies >= 1, 'reconcile discrepancy CSV')

    // Scenario 1B: Reject APR-01 -> SQLite transactions & documents must remain unchanged
    await decide('APR-01', 'rejected')
    const afterReject = getDatabaseSummary()
    assert(afterReject.discrepancies === 2, 'reject must not change transaction discrepancies')
    assert(afterReject.documents === 1, 'reject must not create PDF document')
    assert(
      listAuditLogs(10).some((l) => l.approvalId === 'APR-01' && l.decision === 'rejected'),
      'reject must append audit log'
    )

    // Scenario 1C: Reset & Approve APR-01 -> transactions matched + PDF Laba Rugi created on disk
    resetDemoDatabase()
    await decide('APR-01', 'approved')
    const afterRecApprove = getDatabaseSummary()
    assert(afterRecApprove.discrepancies === 0, 'approve reconciliation must mark all matched')
    assert(
      !listApprovals('pending_approval').some((a) => a.id === 'APR-01'),
      'APR-01 removed from pending queue'
    )
    assert(
      listAuditLogs(10).some((l) => l.approvalId === 'APR-01' && l.decision === 'approved'),
      'approve reconciliation audit log'
    )
    const plDoc = listDocuments().find((d) => d.title === 'Laporan_Laba_Rugi_Des2026.pdf')
    assert(plDoc && plDoc.filePath && existsSync(plDoc.filePath), 'PDF Laba Rugi exists on disk')
    const plBytes = readFileSync(plDoc!.filePath!)
    assert(
      plBytes.length > 1024 && plBytes.subarray(0, 5).toString('ascii') === '%PDF-',
      'PDF Laba Rugi valid PDF binary'
    )

    // Scenario 2: Low stock check + Approve APR-02 with edited stepper quantities + PDF PO
    const lowBefore = listLowStock()
    assert(lowBefore.length === 2, '2 low stock SKUs before PO approval')
    await decide('APR-02', 'approved', null, { 'SKU-01': 15, 'SKU-02': 30 })

    const po = listPurchaseOrders().find((p) => p.poNumber === 'PO-2026-1213')
    assert(po && po.status === 'approved', 'PO-2026-1213 approved')
    assert(po!.totalAmount === 15 * 185000 + 30 * 21500, 'PO total reflects edited quantities')
    const invAfter = listInventory()
    const sku01 = invAfter.find((i) => i.id === 'SKU-01')
    const sku02 = invAfter.find((i) => i.id === 'SKU-02')
    assert(sku01?.stock === 18 && sku02?.stock === 38, 'inventory stock incremented after PO')
    assert(listLowStock().length === 0, '0 low stock SKUs after PO approval')

    const poDoc = listDocuments().find((d) => d.title === 'PO-2026-1213.pdf')
    assert(poDoc && poDoc.filePath && existsSync(poDoc.filePath), 'PDF PO exists on disk')
    const poBytes = readFileSync(poDoc!.filePath!)
    assert(
      poBytes.length > 1024 && poBytes.subarray(0, 5).toString('ascii') === '%PDF-',
      'PDF PO valid PDF binary'
    )
    assert(
      listAuditLogs(10).some((l) => l.approvalId === 'APR-02' && l.decision === 'approved'),
      'approve PO audit log'
    )

    // Read-only guard verification
    assert(approvalMode('read_only') === 'read_only', 'read_only mode set')
    assert(approvalMode('ask') === 'ask', 'ask mode restored')

    console.log(
      JSON.stringify({
        ok: true,
        scenario1: {
          csvExact: { matched: recExact.matched, discrepancies: recExact.discrepancies },
          csvMissing: { matched: recMissing.matched, discrepancies: recMissing.discrepancies },
          rejectPreservedDb: afterReject.discrepancies === 2 && afterReject.documents === 1,
          approveDiscrepancies: afterRecApprove.discrepancies,
          plPdfBytes: plBytes.length
        },
        scenario2: {
          poStatus: po!.status,
          poTotalAmount: po!.totalAmount,
          sku01Stock: sku01!.stock,
          sku02Stock: sku02!.stock,
          lowStockAfter: listLowStock().length,
          poPdfBytes: poBytes.length
        }
      })
    )
    closeDatabase()
    rmSync(qaDir, { recursive: true, force: true })
    app.exit(0)
  } catch (err) {
    console.error(err instanceof Error ? err.stack ?? err.message : String(err))
    closeDatabase()
    rmSync(qaDir, { recursive: true, force: true })
    app.exit(1)
  }
}

app.whenReady().then(async () => {
  logStartup(`app-starting electron=${process.versions.electron} node=${process.versions.node}`)
  electronApp.setAppUserModelId('id.astrolabe.desktop')

  if (isVerifyQaMode) {
    await runQaVerification()
    return
  }

  logStartup('db-init-start')
  try {
    initDatabase()
    logStartup('db-init-ok')
  } catch (err) {
    const message = err instanceof Error ? err.stack ?? err.message : String(err)
    logStartup(`db-init-error: ${message}`)
  }

  if (isVerifyDbMode) {
    const initial = getDatabaseSummary()
    const afterReset = resetDemoDatabase()
    console.log(JSON.stringify({ ok: true, initial, afterReset }))
    closeDatabase()
    app.exit(0)
    return
  }

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpcHandlers()
  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('will-quit', () => {
  closeDatabase()
})

app.on('window-all-closed', () => {
  if (isVerifyQaMode) return
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
