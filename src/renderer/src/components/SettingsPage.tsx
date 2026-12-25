import { useEffect, useState } from 'react'
import {
  Check,
  Database,
  ExternalLink,
  Eye,
  FolderOpen,
  Hand,
  Loader2,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react'
import type { DatabaseSummary } from '@shared/db'
import type { AgentModel, AstrolabeAppInfo, AstrolabeModelId, HitlMode } from '@shared/ipc'
import astrolabeLogo from '../assets/astrolabe-logo.png'
import { ModelBrandLogo } from './ModelBrandLogo'

interface SettingsPageProps {
  mode: HitlMode
  onChangeMode: (mode: HitlMode) => void
  models: AgentModel[]
  model: AstrolabeModelId
  onChangeModel: (model: AstrolabeModelId) => void
  appInfo: AstrolabeAppInfo | null
  dbSummary: DatabaseSummary | null
  chatCount: number
  onClearChatHistory: () => void
  onResetAllData: () => Promise<void>
}

const MODE_OPTIONS: Array<{
  id: HitlMode
  label: string
  description: string
}> = [
  {
    id: 'ask',
    label: 'Tanya dulu',
    description: 'Minta persetujuan pemilik sebelum mengubah catatan atau menerbitkan dokumen.'
  },
  {
    id: 'read_only',
    label: 'Mode baca saja',
    description: 'Hanya membaca dan menganalisis data lokal tanpa mutasi.'
  }
]

const MODEL_DESCRIPTIONS: Record<string, string> = {
  'astrolabe-auto': 'Pilihan otomatis terbaik untuk setiap tugas operasional.',
  'gemini-3.5-flash-lite': 'Cepat untuk cek stok, ringkasan kas & tanya jawab harian.',
  'openai/gpt-oss-120b': 'Analisis mendalam, rekonsiliasi rumit & penyusunan draf PO.',
  'qwen/qwen3.8-27b': 'Seimbang untuk pencatatan transaksi & rekap operasional.'
}

export function SettingsPage({
  mode,
  onChangeMode,
  models,
  model,
  onChangeModel,
  appInfo,
  dbSummary,
  chatCount,
  onClearChatHistory,
  onResetAllData
}: SettingsPageProps) {
  const [confirmDialog, setConfirmDialog] = useState<'clear_chats' | 'reset_data' | null>(null)
  const [dialogVisible, setDialogVisible] = useState(false)
  const [chatClearedMsg, setChatClearedMsg] = useState<string | null>(null)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)

  useEffect(() => {
    if (!confirmDialog) {
      setDialogVisible(false)
      return
    }
    const raf = requestAnimationFrame(() => setDialogVisible(true))
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !resetting) {
        setConfirmDialog(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [confirmDialog, resetting])

  const handleOpenFolder = async (targetPath?: string) => {
    setFolderError(null)
    if (!targetPath || !window.astrolabe?.files) {
      setFolderError('Lokasi folder lokal hanya tersedia di aplikasi desktop Astrolabe.')
      return
    }
    const res = await window.astrolabe.files.openPath(targetPath)
    if (!res.ok) {
      setFolderError(res.error ?? 'Gagal membuka folder lokal.')
    }
  }

  const handleConfirmClearChats = () => {
    onClearChatHistory()
    setConfirmDialog(null)
    setChatClearedMsg('Riwayat percakapan lokal berhasil dibersihkan.')
  }

  const handleConfirmReset = async () => {
    if (resetting) return
    setResetError(null)
    setResetting(true)
    try {
      await onResetAllData()
      setConfirmDialog(null)
    } catch (err) {
      setConfirmDialog(null)
      const rawMsg =
        err instanceof Error && err.message ? err.message : 'Gagal mereset data aplikasi.'
      const cleanMsg = rawMsg
        .replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '')
        .trim()
      setResetError(cleanMsg || 'Gagal mereset data aplikasi.')
    } finally {
      setResetting(false)
    }
  }

  const pdfFolderDisplay = appInfo?.documentsPath ?? 'Documents\\Astrolabe'
  const dbPathDisplay = dbSummary?.dbPath ?? appInfo?.userDataPath ?? 'astrolabe.sqlite'

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
      <div className="w-full max-w-[740px] mx-auto flex flex-col gap-6 pb-8">
        {/* Header */}
        <header>
          <h1 className="font-display text-[28px] leading-[1.1] font-normal tracking-[-0.015em] text-ink-primary">
            Pengaturan
          </h1>
          <p className="text-[13px] text-ink-secondary mt-1">
            Preferensi agen default, penyimpanan lokal, dan informasi aplikasi
          </p>
        </header>

        {/* Card 1: Preferensi Agen Default */}
        <section className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-5">
          <div>
            <h2 className="text-[14px] font-medium text-ink-primary">Preferensi Agen Default</h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Berlaku setiap kali Anda membuka Beranda atau memulai Tugas baru.
            </p>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-ink-secondary mb-2.5">
              Model Default (Tugas Baru)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {models.map((item) => {
                const selected = item.id === model || item.label === model
                const desc = MODEL_DESCRIPTIONS[item.id]
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeModel(item.id)}
                    className={`text-left px-3 py-2.5 rounded-xl border transition-colors flex items-start justify-between gap-2.5 ${
                      selected
                        ? 'bg-brass/15 border-brass/50 text-ink-primary'
                        : 'bg-composer-inner border-hairline text-ink-secondary hover:text-ink-primary hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <ModelBrandLogo brand={item.brand} className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-ink-primary truncate">
                          {item.label}
                        </div>
                        {desc && (
                          <div className="text-[11px] text-ink-muted leading-snug mt-0.5">
                            {desc}
                          </div>
                        )}
                      </div>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-brass shrink-0 mt-0.5" />}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-ink-secondary mb-2.5">
              Mode Persetujuan Default
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODE_OPTIONS.map((option) => {
                const selected = mode === option.id
                const ModeIcon = option.id === 'ask' ? Hand : Eye
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onChangeMode(option.id)}
                    className={`text-left px-3 py-2.5 rounded-xl border transition-colors flex items-start justify-between gap-2.5 ${
                      selected
                        ? 'bg-brass/15 border-brass/50 text-ink-primary'
                        : 'bg-composer-inner border-hairline text-ink-secondary hover:text-ink-primary hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <ModeIcon
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          selected ? 'text-brass' : 'text-ink-muted'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-ink-primary">
                          {option.label}
                        </div>
                        <div className="text-[11px] text-ink-muted leading-snug mt-0.5">
                          {option.description}
                        </div>
                      </div>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-brass shrink-0 mt-0.5" />}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Card 2: Penyimpanan & Data Lokal */}
        <section className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-4">
          <div>
            <h2 className="text-[14px] font-medium text-ink-primary">Penyimpanan &amp; Data Lokal</h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Seluruh catatan transaksi, stok, dan dokumen PDF disimpan lokal di perangkat Anda.
            </p>
          </div>

          {folderError && <div className="text-[12px] text-red-400">{folderError}</div>}

          <div className="flex flex-col divide-y divide-hairline">
            <div className="py-3 first:pt-0 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-ink-primary">Folder Ekspor PDF</div>
                <div className="text-[11.5px] text-ink-muted truncate max-w-[460px] mt-0.5">
                  {pdfFolderDisplay}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenFolder(appInfo?.documentsPath)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-composer-inner border border-hairline text-[12px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5 text-brass" />
                <span>Buka Folder</span>
              </button>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-ink-primary">Database Lokal</div>
                <div className="text-[11.5px] text-ink-muted truncate max-w-[460px] mt-0.5">
                  {dbPathDisplay}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenFolder(appInfo?.userDataPath)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-composer-inner border border-hairline text-[12px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors shrink-0"
              >
                <Database className="w-3.5 h-3.5 text-brass" />
                <span>Buka Folder</span>
              </button>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-ink-primary">Hapus Riwayat Chat</div>
                <div className="text-[11.5px] text-ink-muted mt-0.5">
                  {chatClearedMsg ??
                    `${chatCount} percakapan tersimpan (data pembukuan & stok tetap aman)`}
                </div>
              </div>
              <button
                type="button"
                disabled={chatCount === 0}
                onClick={() => {
                  setChatClearedMsg(null)
                  setConfirmDialog('clear_chats')
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-composer-inner border border-hairline text-[12px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 text-ink-muted" />
                <span>Hapus Riwayat</span>
              </button>
            </div>

            <div className="pt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-ink-primary">
                  Reset Total Data Aplikasi
                </div>
                <div className="text-[11.5px] text-ink-muted mt-0.5">
                  Menghapus seluruh data lokal dan mengulang dari halaman Onboarding.
                </div>
                {resetError && <div className="text-[11.5px] text-red-400 mt-1">{resetError}</div>}
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={() => {
                  setResetError(null)
                  setConfirmDialog('reset_data')
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-500/35 text-[12px] font-medium text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Data</span>
              </button>
            </div>
          </div>
        </section>

        {/* Card 3: Tentang Astrolabe */}
        <section className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={astrolabeLogo}
              alt="Astrolabe"
              className="w-8 h-8 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium text-ink-primary">Astrolabe</div>
              <div className="text-[12px] text-ink-muted">
                Versi {appInfo?.version ?? '0.1.0'} · Penyimpanan lokal di perangkat
              </div>
            </div>
          </div>

          <a
            href="https://astrolabe.demmagence.biz.id"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-composer-inner border border-hairline text-[12px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors shrink-0"
          >
            <span>Kunjungi Website</span>
            <ExternalLink className="w-3.5 h-3.5 text-brass" />
          </a>
        </section>
      </div>

      {confirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            confirmDialog === 'clear_chats'
              ? 'Konfirmasi hapus riwayat chat'
              : 'Konfirmasi reset total data aplikasi'
          }
          className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${
            dialogVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            onClick={() => {
              if (!resetting) setConfirmDialog(null)
            }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <div
            className={`relative z-10 w-full max-w-[390px] rounded-2xl bg-floating border border-hairline p-5 shadow-[0_24px_64px_rgba(0,0,0,0.65)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              dialogVisible ? 'scale-100 translate-y-0' : 'scale-95 translate-y-2'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-medium text-ink-primary">
                  {confirmDialog === 'clear_chats'
                    ? 'Hapus semua riwayat chat?'
                    : 'Reset total data aplikasi?'}
                </h2>
                <p className="text-[12.5px] leading-relaxed text-ink-secondary mt-1.5">
                  {confirmDialog === 'clear_chats'
                    ? `Seluruh percakapan di daftar riwayat (${chatCount} sesi) akan dihapus. Data pembukuan, stok, dan dokumen lokal tetap aman.`
                    : 'Seluruh profil bisnis, transaksi, stok, dokumen, dan riwayat chat di perangkat ini akan dihapus dan aplikasi kembali ke halaman Onboarding.'}
                </p>
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmDialog(null)}
                aria-label="Tutup dialog konfirmasi"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-white/[0.06] transition-colors shrink-0 disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmDialog(null)}
                className="px-3.5 py-2 rounded-xl text-[12.5px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors disabled:opacity-40"
              >
                Batal
              </button>
              {confirmDialog === 'clear_chats' ? (
                <button
                  type="button"
                  onClick={handleConfirmClearChats}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/35 text-[12.5px] font-medium text-red-400 hover:bg-red-500/25 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Riwayat</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleConfirmReset()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/35 text-[12.5px] font-medium text-red-400 hover:bg-red-500/25 transition-colors disabled:opacity-50"
                >
                  {resetting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Reset Data</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
