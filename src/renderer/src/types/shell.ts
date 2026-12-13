import type { ApprovalActionType } from '@shared/db'
import type { AstrolabeModelId, HitlMode } from '@shared/ipc'

export type NavSection = 'home' | 'approvals' | 'bookkeeping' | 'inventory' | 'documents'

export interface ComposerAttachment {
  id: string
  name: string
  sizeLabel: string
}

export interface RecentSession {
  id: string
  title: string
  timestampLabel: string
  mode: HitlMode
  model: AstrolabeModelId
  approvalId?: string
  artifactType?: ApprovalActionType
  prompt?: string
  attachments?: ComposerAttachment[]
  statusLabel?: string
}
