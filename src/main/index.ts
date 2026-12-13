import { appendFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, ipcMain, nativeImage, shell } from 'electron'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { IPC_CHANNELS, type AstrolabeAppInfo, type AstrolabePingResult } from '@shared/ipc'
import { closeDatabase, initDatabase } from './db/database'
import { registerDatabaseIpcHandlers } from './db/ipc'
import { registerAgent } from './agent/runtime'
import { getDatabaseSummary, resetDemoDatabase } from './db/repository'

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
