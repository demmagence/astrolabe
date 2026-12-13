export const AVAILABLE_MODELS = [
  'DeepSeek V4.1 Flash',
  'MiniMax M3.1 Flash',
  'GLM-5.3 Flash',
  'Nemotron 3.5 Super VL',
  'MiMo-V2.6 Flash'
] as const

export type AstrolabeModelId = (typeof AVAILABLE_MODELS)[number]

export type HitlMode = 'ask' | 'read_only'

export const IPC_CHANNELS = {
  APP_INFO: 'astrolabe:app:info',
  APP_PING: 'astrolabe:app:ping',
  WINDOW_MINIMIZE: 'astrolabe:window:minimize',
  WINDOW_MAXIMIZE: 'astrolabe:window:maximize',
  WINDOW_CLOSE: 'astrolabe:window:close'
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

export interface AstrolabeApi {
  getAppInfo: () => Promise<AstrolabeAppInfo>
  ping: () => Promise<AstrolabePingResult>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  closeWindow: () => Promise<void>
}
