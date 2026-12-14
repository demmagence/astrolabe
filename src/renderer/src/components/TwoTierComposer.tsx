import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  Loader2,
  Plus,
  ShieldCheck,
  Store,
  X
} from 'lucide-react'
import { DEFAULT_MODELS, type AgentModel, type AstrolabeModelId, type HitlMode } from '@shared/ipc'
import type { ComposerAttachment } from '../types/shell'
import { ModelBrandLogo } from './ModelBrandLogo'

interface TwoTierComposerProps {
  textareaRef: RefObject<HTMLTextAreaElement>
  value: string
  onChange: (value: string) => void
  attachments: ComposerAttachment[]
  onAddFiles: (files: FileList) => void
  onRemoveAttachment: (id: string) => void
  mode: HitlMode
  onChangeMode: (mode: HitlMode) => void
  models?: AgentModel[]
  model: AstrolabeModelId
  onChangeModel: (model: AstrolabeModelId) => void
  onSubmit: () => void
  busy?: boolean
  workspaceName?: string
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

export function TwoTierComposer({
  textareaRef,
  value,
  onChange,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  mode,
  onChangeMode,
  models = DEFAULT_MODELS,
  model,
  onChangeModel,
  onSubmit,
  busy = false,
  workspaceName = 'Workspace Lokal'
}: TwoTierComposerProps) {
  const modelList = models.length > 0 ? models : DEFAULT_MODELS
  const selectedModel =
    modelList.find((item) => item.id === model || item.label === model) ?? modelList[0]
  const [openMenu, setOpenMenu] = useState<'mode' | 'model' | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) {
        setOpenMenu(null)
      }
    }
    const handleEscape = (event: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [value, textareaRef])

  const canSubmit = !busy && (value.trim().length > 0 || attachments.length > 0)
  const activeModeLabel = mode === 'ask' ? 'Tanya dulu' : 'Mode baca saja'

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (canSubmit) {
        onSubmit()
      }
    }
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onAddFiles(event.target.files)
      event.target.value = ''
    }
  }

  return (
    <div
      ref={dockRef}
      className="w-full max-w-[700px] rounded-[20px] bg-composer-shell border border-hairline p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.5)]"
    >
      {/* Tier 1: Inner input box */}
      <div className="rounded-[14px] bg-composer-inner border border-composer-border px-3.5 pt-3 pb-2.5 flex flex-col gap-2.5 focus-within:border-brass/50 transition-colors">
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((file) => (
              <span
                key={file.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-active border border-hairline text-[11.5px] text-ink-secondary"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-teal-light shrink-0" />
                <span className="truncate max-w-[180px] text-ink-primary">{file.name}</span>
                <span className="text-ink-muted">{file.sizeLabel}</span>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(file.id)}
                  aria-label={`Hapus lampiran ${file.name}`}
                  className="text-ink-muted hover:text-ink-primary transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={2}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Tulis instruksi kas, rekonsiliasi QRIS, atau cek stok bahan baku..."
          className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:outline-none max-h-[160px]"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Lampirkan file CSV"
              aria-label="Lampirkan CSV"
              className="w-8 h-8 rounded-lg border border-hairline bg-floating/70 hover:bg-active text-ink-secondary hover:text-ink-primary inline-flex items-center justify-center transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSubmit}
            aria-label="Kirim instruksi"
            title="Kirim instruksi"
            className="w-8 h-8 rounded-lg bg-brass hover:bg-brass-hover text-[#141210] inline-flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tier 2: Outer dock controls */}
      <div className="px-2.5 pt-2 pb-1 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
          <Store className="w-3.5 h-3.5 text-brass shrink-0" />
          <span>{workspaceName}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Mode Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'mode' ? null : 'mode'))}
              aria-expanded={openMenu === 'mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors"
            >
              {mode === 'ask' ? (
                <ShieldCheck className="w-3.5 h-3.5 text-teal-light" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-ink-muted" />
              )}
              <span>{activeModeLabel}</span>
              <ChevronDown className="w-3 h-3 text-ink-muted" />
            </button>

            {openMenu === 'mode' && (
              <div
                role="listbox"
                aria-label="Pilih mode persetujuan"
                className="absolute right-0 bottom-full mb-2 w-[280px] rounded-xl bg-floating border border-hairline p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] z-40"
              >
                {MODE_OPTIONS.map((option) => {
                  const selected = mode === option.id
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChangeMode(option.id)
                        setOpenMenu(null)
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors flex items-start justify-between gap-2 ${
                        selected ? 'bg-active text-ink-primary' : 'hover:bg-white/[0.045] text-ink-secondary'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-ink-primary">
                          {option.label}
                        </div>
                        <div className="text-[11px] text-ink-muted leading-snug mt-0.5">
                          {option.description}
                        </div>
                      </div>
                      {selected && <Check className="w-3.5 h-3.5 text-brass shrink-0 mt-0.5" />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Direct Model Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'model' ? null : 'model'))}
              aria-expanded={openMenu === 'model'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors"
            >
              <ModelBrandLogo brand={selectedModel.brand} className="w-3.5 h-3.5 shrink-0" />
              <span>{selectedModel.label}</span>
              <ChevronDown className="w-3 h-3 text-ink-muted" />
            </button>

            {openMenu === 'model' && (
              <div
                role="listbox"
                aria-label="Pilih model AI"
                className="absolute right-0 bottom-full mb-2 w-[260px] max-h-[280px] overflow-y-auto rounded-xl bg-floating border border-hairline p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] z-40"
              >
                {modelList.map((modelOption) => {
                  const selected = selectedModel.id === modelOption.id
                  return (
                    <button
                      key={modelOption.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChangeModel(modelOption.id)
                        setOpenMenu(null)
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-[12.5px] transition-colors flex items-center justify-between gap-2 ${
                        selected
                          ? 'bg-active text-ink-primary font-medium'
                          : 'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.045]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <ModelBrandLogo brand={modelOption.brand} className="w-4 h-4 shrink-0" />
                        <span className="truncate">{modelOption.label}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-brass shrink-0" />}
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
