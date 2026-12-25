import type { ApprovalActionType } from '@shared/db'
import type { AstrolabeModelId, HitlMode } from '@shared/ipc'

export type NavSection =
  | 'home'
  | 'approvals'
  | 'bookkeeping'
  | 'inventory'
  | 'documents'
  | 'profile'
  | 'settings'

export interface ComposerAttachment {
  id: string
  name: string
  sizeLabel: string
  content?: string
  truncated?: boolean
}

export type ToolStepStatus = 'running' | 'completed' | 'failed' | 'waiting_hitl'

export interface ToolCallStep {
  id: string
  title: string
  status: ToolStepStatus
  ms?: number
  summary?: string
  approvalId?: string
}

export interface ThreadMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachments?: ComposerAttachment[]
  toolCalls?: ToolCallStep[]
  streaming?: boolean
  error?: string
  createdAt: string
}

export type SessionStatus =
  | 'idle'
  | 'streaming'
  | 'pending_approval'
  | 'approved'
  | 'revision_requested'
  | 'rejected'
  | 'completed'

export interface RecentSession {
  id: string
  title: string
  timestampLabel: string
  updatedAt?: number
  mode: HitlMode
  model: AstrolabeModelId
  status: SessionStatus
  messages: ThreadMessage[]
  approvalId?: string
  artifactType?: ApprovalActionType
  prompt?: string
  attachments?: ComposerAttachment[]
  statusLabel?: string
}
