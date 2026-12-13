import type { AstrolabeApi } from '@shared/ipc'

declare global {
  interface Window {
    astrolabe: AstrolabeApi
  }
}

export {}
