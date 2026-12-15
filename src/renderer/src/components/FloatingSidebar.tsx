import { useEffect, useState } from 'react'
import {
  BookOpen,
  FileText,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck
} from 'lucide-react'
import astrolabeLogo from '../assets/astrolabe-logo.png'
import type { NavSection, RecentSession } from '../types/shell'

interface FloatingSidebarProps {
  collapsed: boolean
  onToggleCollapse: () => void
  onFocusComposer: () => void
  onOpenSearch: () => void
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
  pendingApprovalsCount: number
  recentSessions: RecentSession[]
  activeSessionId: string | null
  onSelectSession: (sessionId: string) => void
  workspaceName?: string
  workspaceAvatar?: string | null
  enteredFromOnboarding?: boolean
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
  onOpenSearch,
  activeSection,
  onSelectSection,
  pendingApprovalsCount,
  recentSessions,
  activeSessionId,
  onSelectSession,
  workspaceName = 'Workspace Lokal',
  workspaceAvatar = null,
  enteredFromOnboarding = false
}: FloatingSidebarProps) {
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let raf1 = 0
    let raf2 = 0

    if (enteredFromOnboarding) {
      timer = setTimeout(() => {
        setEntered(true)
      }, 240)
    } else {
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setEntered(true)
        })
      })
    }

    return () => {
      if (timer) clearTimeout(timer)
      if (raf1) cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
    }
  }, [enteredFromOnboarding])

  const isHidden = collapsed || !entered

  return (
    <>
      <button
        type="button"
        onClick={onToggleCollapse}
        title="Buka sidebar"
        aria-label="Buka sidebar"
        aria-hidden={!(collapsed && entered)}
        tabIndex={collapsed && entered ? 0 : -1}
        className={`fixed top-[25px] left-[25px] z-30 w-7 h-7 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-all duration-300 ${
          collapsed && entered
            ? 'opacity-100 scale-100 pointer-events-auto'
            : 'opacity-0 scale-90 pointer-events-none'
        }`}
      >
        <PanelLeftOpen className="w-4 h-4" />
      </button>

      <div
        className={`shrink-0 h-full overflow-hidden transition-[width] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          collapsed ? 'w-0' : 'w-[264px]'
        }`}
      >
        <aside
          aria-label="Navigasi utama Astrolabe"
          aria-hidden={isHidden}
          className={`w-[244px] h-[calc(100vh-20px)] m-[10px] rounded-[16px] bg-floating border border-hairline shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden relative z-20 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isHidden
              ? '-translate-x-[264px] opacity-0 pointer-events-none'
              : 'translate-x-0 opacity-100'
          }`}
        >
          <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Lipat sidebar"
                aria-label="Lipat sidebar"
                className="group/logo relative w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white/5 transition-colors shrink-0"
              >
                <img
                  src={astrolabeLogo}
                  alt="Astrolabe"
                  className="w-6 h-6 object-contain transition-all duration-200 group-hover/logo:opacity-0 group-hover/logo:scale-75"
                />
                <PanelLeftClose className="w-4 h-4 text-ink-primary absolute inset-0 m-auto opacity-0 scale-75 transition-all duration-200 group-hover/logo:opacity-100 group-hover/logo:scale-100" />
              </button>
              <span className="font-display text-[19px] leading-none translate-y-[1.5px] tracking-[-0.015em] text-ink-primary select-none truncate">
                Astrolabe
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenSearch}
              title="Cari riwayat chat"
              aria-label="Cari riwayat chat"
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors shrink-0"
            >
              <Search className="w-4 h-4" />
            </button>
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

      <div className="mt-3 pt-2 flex-1 min-h-0 flex flex-col">
        <div className="px-4 mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
          Terbaru
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar px-2.5 pb-2 flex flex-col gap-0.5">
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

      <div className="px-2.5 pb-2.5 pt-1 flex items-center gap-1">
        <button
          type="button"
          onClick={() => onSelectSection('profile')}
          className={`flex-1 px-2.5 py-2 rounded-[10px] transition-colors flex items-center gap-2.5 min-w-0 text-left ${
            activeSection === 'profile'
              ? 'bg-active text-ink-primary'
              : 'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.045]'
          }`}
        >
          {workspaceAvatar ? (
            <img
              src={workspaceAvatar}
              alt={workspaceName}
              className="w-7 h-7 rounded-full object-cover border border-brass/30 shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-brass/15 border border-brass/30 text-brass text-[12px] font-semibold flex items-center justify-center shrink-0">
              {workspaceName.trim().charAt(0).toUpperCase() || 'A'}
            </div>
          )}
          <div className="text-[12.5px] font-medium text-ink-primary truncate">
            {workspaceName}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('settings')}
          title="Pengaturan"
          aria-label="Pengaturan"
          className={`w-9 h-9 rounded-[10px] shrink-0 flex items-center justify-center transition-colors ${
            activeSection === 'settings'
              ? 'bg-active text-ink-primary'
              : 'text-ink-muted hover:text-ink-primary hover:bg-white/[0.045]'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
        </aside>
      </div>
    </>
  )
}
