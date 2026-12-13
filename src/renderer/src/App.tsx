import { useEffect, useState } from 'react'
import { ShieldCheck, CheckCircle2, Database, RotateCcw } from 'lucide-react'
import type { DatabaseSummary } from '@shared/db'
import type { AstrolabeAppInfo } from '@shared/ipc'
import astrolabeLogo from './assets/astrolabe-logo.png'
import { AgentPanel } from './AgentPanel'

interface BridgeStatus {
  info: AstrolabeAppInfo | null
  db: DatabaseSummary | null
  latencyMs: number | null
  error: string | null
}

export default function App() {
  const [status, setStatus] = useState<BridgeStatus>({
    info: null,
    db: null,
    latencyMs: null,
    error: null
  })
  const [resetVersion,setResetVersion]=useState(0)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    let active = true
    const checkBridge = async () => {
      try {
        const started = performance.now()
        const [info, ping, db] = await Promise.all([
          window.astrolabe.getAppInfo(),
          window.astrolabe.ping(),
          window.astrolabe.db.getSummary()
        ])
        if (!active) return
        const latencyMs = ping.ok ? Math.max(1, Math.round(performance.now() - started)) : null
        setStatus({ info, db, latencyMs, error: null })
      } catch (err) {
        if (!active) return
        setStatus({
          info: null,
          db: null,
          latencyMs: null,
          error: err instanceof Error ? err.message : 'Gagal terhubung ke IPC Main Process'
        })
      }
    }
    void checkBridge()
    return () => {
      active = false
    }
  }, [])

  const handleResetDemo = async () => {
    setResetting(true)
    try {
      const db = await window.astrolabe.db.resetDemoData()
      setStatus((prev) => ({ ...prev, db, error: null }))
      setResetVersion(v=>v+1)
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Gagal memuat ulang data demo'
      }))
    } finally {
      setResetting(false)
    }
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden flex items-center justify-center bg-canvas text-ink-primary">
      <div className="canvas-dots" />

      <section className="relative z-10 w-full max-w-[560px] max-h-[94vh] overflow-auto mx-6 rounded-2xl bg-floating border border-hairline p-7 shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={astrolabeLogo}
            alt="Astrolabe"
            className="w-9 h-9 object-contain shrink-0"
          />
          <div>
            <h1 className="font-display text-[28px] leading-tight font-normal tracking-[-0.015em] text-ink-primary">
              Astrolabe
            </h1>
            <p className="text-[12.5px] text-ink-muted">
              Fondasi desktop local-first · Kedai Kopi Pagi
            </p>
          </div>
        </div>

        <AgentPanel key={resetVersion} onSummary={db=>setStatus(prev=>({...prev,db}))} />
        <div className="rounded-xl bg-composer-inner border border-composer-border p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <ShieldCheck className="w-4 h-4 text-brass" />
              <span>Preload IPC Bridge (`contextIsolation`)</span>
            </span>
            {status.info ? (
              <span className="inline-flex items-center gap-1.5 text-teal-light font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Terhubung ({status.latencyMs} ms)</span>
              </span>
            ) : status.error ? (
              <span className="text-danger font-medium">Gagal</span>
            ) : (
              <span className="text-ink-muted">Memeriksa...</span>
            )}
          </div>

          {status.info && (
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-hairline text-[12px]">
              <div>
                <div className="text-ink-muted">Versi Aplikasi</div>
                <div className="text-ink-primary font-medium mt-0.5">v{status.info.version}</div>
              </div>
              <div>
                <div className="text-ink-muted">Platform</div>
                <div className="text-ink-primary font-medium mt-0.5">
                  {status.info.platform} ({status.info.arch})
                </div>
              </div>
            </div>
          )}

          {status.error && <p className="text-[12px] text-danger">{status.error}</p>}
        </div>

        {status.db && (
          <div className="rounded-xl bg-composer-inner border border-composer-border p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <span className="inline-flex items-center gap-2 text-ink-secondary">
                <Database className="w-4 h-4 text-brass" />
                <span>SQLite Lokal (`kedai-kopi-pagi.sqlite`)</span>
              </span>
              <button
                type="button"
                onClick={handleResetDemo}
                disabled={resetting}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-composer-border text-[11.5px] text-ink-secondary hover:text-ink-primary hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{resetting ? 'Memuat...' : 'Muat ulang data demo'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-hairline text-[12px]">
              <div>
                <div className="text-ink-muted">Transaksi QRIS / Kas</div>
                <div className="text-ink-primary font-medium mt-0.5">
                  {status.db.transactions} pos · {status.db.discrepancies} selisih
                </div>
              </div>
              <div>
                <div className="text-ink-muted">Stok Bahan Baku</div>
                <div className="text-ink-primary font-medium mt-0.5">
                  {status.db.inventory} SKU · {status.db.lowStock} menipis
                </div>
              </div>
              <div>
                <div className="text-ink-muted">Antrean Persetujuan</div>
                <div className="text-brass font-medium mt-0.5">
                  {status.db.pendingApprovals} menunggu
                </div>
              </div>
              <div>
                <div className="text-ink-muted">Dokumen &amp; Audit</div>
                <div className="text-ink-primary font-medium mt-0.5">
                  {status.db.documents} PDF · {status.db.auditLogs} log
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
