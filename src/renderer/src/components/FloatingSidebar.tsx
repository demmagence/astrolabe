import {
  BookOpen,
  FileText,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  ShieldCheck,
  SquarePen
} from 'lucide-react'
import astrolabeLogo from '../assets/astrolabe-logo.png'
import type { NavSection, RecentSession } from '../types/shell'

interface FloatingSidebarProps {
  collapsed: boolean
  onToggleCollapse: () => void
  onFocusComposer: () => void
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
  pendingApprovalsCount: number
  recentSessions: RecentSession[]
  activeSessionId: string | null
  onSelectSession: (sessionId: string) => void
  onResetDemo: () => void
  resettingDemo: boolean
  workspaceName?: string
}

const NAV_ITEMS: Array<{
  id: NavSection
  label: string
  icon: typeof Plus
}> = [
  { id: 'home', label: 'Tugas baru', icon: Plus },
  { id: 'approvals', label: 'Persetujuan', icon: ShieldCheck },
  { id: 'bookkeeping', label: 'Pembukuan', icon: BookOpen },
  { id: 'inventory', label: 'Stok & PO', icon: Package },
  { id: 'documents', label: 'Dokumen', icon: FileText }
]

export function FloatingSidebar({
  collapsed,
  onToggleCollapse,
  onFocusComposer,
  activeSection,
  onSelectSection,
  pendingApprovalsCount,
  recentSessions,
  activeSessionId,
  onSelectSession,
  onResetDemo,
  resettingDemo,
  workspaceName = 'Workspace Lokal'
}: FloatingSidebarProps) {
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        title="Buka sidebar"
        aria-label="Buka sidebar"
        className="fixed top-[14px] left-[14px] z-30 inline-flex items-center justify-center rounded-xl bg-floating border border-hairline p-2 text-ink-secondary hover:text-ink-primary hover:bg-active shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-colors"
      >
        <PanelLeftOpen className="w-4 h-4" />
      </button>
    )
  }

  return (
    <aside
      aria-label="Navigasi utama Astrolabe"
      className="w-[244px] shrink-0 h-[calc(100vh-20px)] m-[10px] rounded-[16px] bg-floating border border-hairline shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden relative z-20 transition-all duration-200"
    >
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onSelectSection('home')
            onFocusComposer()
          }}
          className="inline-flex items-center gap-2.5 min-w-0 text-left group"
        >
          <img
            src={astrolabeLogo}
            alt="Astrolabe"
            className="w-6 h-6 object-contain shrink-0"
          />
          <span className="font-display text-[19px] leading-none tracking-[-0.015em] text-ink-primary group-hover:text-brass transition-colors truncate">
            Astrolabe
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectSection('home')
              onFocusComposer()
            }}
            title="Fokus komposer"
            aria-label="Fokus komposer"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors"
          >
            <SquarePen className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Lipat sidebar"
            aria-label="Lipat sidebar"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
      </div>

      <nav className="px-2.5 py-1.5 flex flex-col gap-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive =
            item.id === activeSection && (item.id !== 'home' || activeSessionId === null)
          const showBadge = item.id === 'approvals' && pendingApprovalsCount > 0

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id)
                if (item.id === 'home') {
                  onFocusComposer()
                }
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[13px] transition-colors ${
                isActive
                  ? 'bg-active text-ink-primary font-medium'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.045]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive || item.id === 'home' ? 'text-brass' : 'text-ink-muted'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>

              {showBadge && (
                <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-brass text-[#141210] text-[11px] font-semibold inline-flex items-center justify-center tabular-nums">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="mt-3 pt-3 border-t border-hairline flex-1 min-h-0 flex flex-col">
        <div className="px-4 mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
          Terbaru
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 pb-2 flex flex-col gap-0.5">
          {recentSessions.length === 0 ? (
            <p className="px-2.5 py-2 text-[12px] text-ink-muted">
              Belum ada sesi tugas terbaru.
            </p>
          ) : (
            recentSessions.map((session) => {
              const isSelected = activeSection === 'home' && activeSessionId === session.id
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onSelectSession(session.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-[10px] transition-colors flex flex-col gap-0.5 ${
                    isSelected
                      ? 'bg-active text-ink-primary'
                      : 'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.045]'
                  }`}
                >
                  <span className="text-[12.5px] leading-snug truncate">{session.title}</span>
                  <span className="text-[11px] text-ink-muted flex items-center justify-between gap-2">
                    <span className="truncate">{session.statusLabel ?? session.model}</span>
                    <span className="shrink-0">{session.timestampLabel}</span>
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>

      <div className="border-t border-hairline px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-full bg-brass/15 border border-brass/30 text-brass text-[12px] font-semibold flex items-center justify-center shrink-0">
            {workspaceName.trim().charAt(0).toUpperCase() || 'A'}
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink-primary truncate">
              {workspaceName}
            </div>
            <div className="text-[11px] text-ink-muted truncate">SQLite Lokal</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onResetDemo}
          disabled={resettingDemo}
          title="Bersihkan data lokal"
          aria-label="Bersihkan data lokal"
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors disabled:opacity-50 shrink-0"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${resettingDemo ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </aside>
  )
}
