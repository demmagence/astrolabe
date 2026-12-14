import { useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquare, Search, X } from 'lucide-react'
import type { RecentSession } from '../types/shell'

interface ChatSearchModalProps {
  open: boolean
  sessions: RecentSession[]
  onClose: () => void
  onSelectSession: (sessionId: string) => void
}

export function ChatSearchModal({
  open,
  sessions,
  onClose,
  onSelectSession
}: ChatSearchModalProps) {
  const [rendered, setRendered] = useState(open)
  const [visible, setVisible] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setRendered(true)
      setQuery('')
      let raf2 = 0
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true)
          inputRef.current?.focus()
        })
      })
      return () => {
        cancelAnimationFrame(raf1)
        cancelAnimationFrame(raf2)
      }
    }

    setVisible(false)
    const timer = setTimeout(() => {
      setRendered(false)
    }, 260)
    return () => clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const trimmedQuery = query.trim().toLowerCase()

  const results = useMemo(() => {
    if (!trimmedQuery) return sessions
    return sessions.filter((session) => {
      if (session.title.toLowerCase().includes(trimmedQuery)) return true
      if (session.statusLabel?.toLowerCase().includes(trimmedQuery)) return true
      return session.messages.some((msg) => msg.content.toLowerCase().includes(trimmedQuery))
    })
  }, [sessions, trimmedQuery])

  if (!rendered) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cari riwayat chat"
      className={`fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 transition-all duration-250 ease-out ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/55 backdrop-blur-md transition-opacity duration-250 ease-out ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        className={`relative z-10 w-full max-w-[560px] rounded-2xl bg-floating border border-hairline shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          visible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-[0.96] -translate-y-2'
        }`}
      >
        <div className="flex items-center gap-3 px-4 py-3.5">
          <Search className="w-4 h-4 text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari riwayat chat..."
            className="w-full bg-transparent text-[14px] text-ink-primary placeholder:text-ink-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-white/5 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className={`overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            trimmedQuery.length > 0
              ? 'max-h-[340px] opacity-100 border-t border-hairline'
              : 'max-h-0 opacity-0 border-t-0'
          }`}
        >
          <div className="max-h-[340px] overflow-y-auto p-2">
            {results.length === 0 ? (
              <div className="px-4 py-6 text-center text-[13px] text-ink-muted">
                Tidak ada riwayat chat yang cocok.
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {results.map((session) => {
                  const matchedMessage = session.messages.find((m) =>
                    m.content.toLowerCase().includes(trimmedQuery)
                  )

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => {
                        onSelectSession(session.id)
                        onClose()
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-active transition-colors flex items-start gap-3 group"
                    >
                      <MessageSquare className="w-4 h-4 text-ink-muted group-hover:text-brass transition-colors mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium text-ink-primary truncate">
                            {session.title}
                          </span>
                          <span className="text-[11px] text-ink-muted shrink-0">
                            {session.timestampLabel}
                          </span>
                        </div>
                        <p className="text-[12px] text-ink-muted truncate mt-0.5">
                          {matchedMessage
                            ? matchedMessage.content.replace(/\s+/g, ' ').trim()
                            : session.statusLabel ?? session.model}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
