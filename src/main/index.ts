import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync } from 'fs'
import { basename, isAbsolute, join, relative, resolve } from 'path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell } from 'electron'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { MAX_CSV_CHARS, truncateCsvAtLineBoundary } from '@shared/csv'
import {
  IPC_CHANNELS,
  type AstrolabeAppInfo,
  type AstrolabePingResult,
  type OpenFileResult,
  type PickedCsvFile
} from '@shared/ipc'
import { closeDatabase, initDatabase } from './db/database'
import { registerDatabaseIpcHandlers } from './db/ipc'
import { registerAgent } from './agent/runtime'
import { getDatabaseSummary, resetDemoDatabase } from './db/repository'

function isPathWithinDirectory(targetPath: string, allowedDir: string): boolean {
  const base = resolve(allowedDir)
  const target = resolve(targetPath)
  const baseNorm = process.platform === 'win32' ? base.toLowerCase() : base
  const targetNorm = process.platform === 'win32' ? target.toLowerCase() : target
  const rel = relative(baseNorm, targetNorm)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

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

  mainWindow.setMenuBarVisibility(false)
  mainWindow.removeMenu()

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
      userDataPath: app.getPath('userData'),
      documentsPath: join(app.getPath('documents'), 'Astrolabe')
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
    const rawContent = readFileSync(filePath, 'utf8')
    const { content, truncated } = truncateCsvAtLineBoundary(rawContent, MAX_CSV_CHARS)

    return {
      name: basename(filePath),
      path: filePath,
      sizeLabel,
      content,
      truncated
    }
  })

  ipcMain.handle(
    IPC_CHANNELS.FILES_OPEN_PATH,
    async (_event, filePath: unknown): Promise<OpenFileResult> => {
      if (typeof filePath !== 'string' || !filePath.trim()) {
        return { ok: false, error: 'Lokasi file lokal belum tersedia.' }
      }
      const docsFolder = resolve(app.getPath('documents'), 'Astrolabe')
      const userDataFolder = resolve(app.getPath('userData'))
      const resolvedPath = resolve(filePath.trim())
      const isAllowed =
        isPathWithinDirectory(resolvedPath, docsFolder) ||
        isPathWithinDirectory(resolvedPath, userDataFolder)
      if (!isAllowed) {
        return {
          ok: false,
          error: 'Akses ditolak: lokasi file berada di luar folder penyimpanan Astrolabe.'
        }
      }
      if (resolvedPath === docsFolder && !existsSync(resolvedPath)) {
        mkdirSync(docsFolder, { recursive: true })
      }
      if (!existsSync(resolvedPath)) {
        return { ok: false, error: 'File tidak ditemukan di lokasi penyimpanan lokal.' }
      }
      try {
        const realTarget = realpathSync(resolvedPath)
        const realAllowedDirs = [docsFolder, userDataFolder].filter((dir) => existsSync(dir)).map((dir) => realpathSync(dir))
        if (!realAllowedDirs.some((dir) => isPathWithinDirectory(realTarget, dir))) {
          return {
            ok: false,
            error: 'Akses ditolak: lokasi file berada di luar folder penyimpanan Astrolabe.'
          }
        }
      } catch {
        return { ok: false, error: 'Akses ditolak: gagal memverifikasi lokasi file lokal.' }
      }
      const errorMessage = await shell.openPath(resolvedPath)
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

app.whenReady().then(() => {
  logStartup(`app-starting electron=${process.versions.electron} node=${process.versions.node}`)
  electronApp.setAppUserModelId('id.astrolabe.desktop')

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

  Menu.setApplicationMenu(null)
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
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
