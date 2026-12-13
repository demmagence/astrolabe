import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type AstrolabeApi } from '@shared/ipc'

const astrolabeApi: AstrolabeApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_INFO),
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.APP_PING),
  minimizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  toggleMaximizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MAXIMIZE),
  closeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE)
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('astrolabe', astrolabeApi)
}
