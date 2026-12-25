import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react'
import {
  AlertTriangle,
  ArrowUp,
  Check,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  Hand,
  Loader2,
  Plus,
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

const MODEL_DESCRIPTIONS: Record<string, string> = {
  'astrolabe-auto': 'Pilihan otomatis terbaik untuk setiap tugas operasional.',
  'gemini-3.5-flash-lite': 'Cepat untuk cek stok, ringkasan kas & tanya jawab harian.',
  'openai/gpt-oss-120b': 'Analisis mendalam, rekonsiliasi rumit & penyusunan draf PO.',
  'qwen/qwen3.8-27b': 'Seimbang untuk pencatatan transaksi & rekap operasional.'
}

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
  busy = false
}: TwoTierComposerProps) {
  const modelList = models.length > 0 ? models : DEFAULT_MODELS
  const selectedModel =
    modelList.find((item) => item.id === model || item.label === model) ?? modelList[0]
  const [openMenu, setOpenMenu] = useState<'mode' | 'model' | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const modeMenuRef = useRef<HTMLDivElement>(null)
  const modelMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (openMenu === 'mode' && modeMenuRef.current && !modeMenuRef.current.contains(target)) {
        setOpenMenu(null)
      } else if (
        openMenu === 'model' &&
        modelMenuRef.current &&
        !modelMenuRef.current.contains(target)
      ) {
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
  }, [openMenu])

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
    <div className="w-full max-w-[700px] rounded-[20px] bg-composer-shell border border-hairline shadow-[0_18px_48px_rgba(0,0,0,0.5)]">
      {/* Tier 1: Inner input box — flush with top/left/right edges */}
      <div className="-m-[1px] mb-0 rounded-[20px] bg-composer-inner border border-composer-border px-4 pt-3.5 pb-2.5 flex flex-col gap-3 focus-within:border-brass/50 transition-colors">
        {attachments.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((file) => (
                <span
                  key={file.id}
                  title={
                    file.truncated
                      ? 'File melebihi batas 16 KB dan dipotong pada batas baris terakhir agar format CSV tetap valid.'
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-active border text-[11.5px] text-ink-secondary ${
                    file.truncated ? 'border-brass/40' : 'border-hairline'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-teal-light shrink-0" />
                  <span className="truncate max-w-[180px] text-ink-primary">{file.name}</span>
                  <span className="text-ink-muted">{file.sizeLabel}</span>
                  {file.truncated && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-brass">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Terpotong</span>
                    </span>
                  )}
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

            {(() => {
              const truncatedFiles = attachments.filter((file) => file.truncated)
              if (truncatedFiles.length === 0) return null
              const warningText =
                truncatedFiles.length === 1
                  ? `File "${truncatedFiles[0].name}" melebihi batas 16 KB. Baris akhir dipotong rapi pada batas baris agar format CSV tetap valid.`
                  : `${truncatedFiles.length} file CSV melebihi batas 16 KB. Baris akhir dipotong rapi pada batas baris agar format CSV tetap valid.`
              return (
                <div
                  role="status"
                  className="inline-flex items-start gap-2 rounded-lg bg-brass/10 border border-brass/30 px-2.5 py-1.5 text-[11.5px] leading-snug text-brass"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{warningText}</span>
                </div>
              )
            })()}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={2}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Lampirkan file CSV mutasi atau stok, lalu minta rekonsiliasi & draf PO"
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
              className="w-8 h-8 rounded-lg hover:bg-white/[0.06] text-ink-secondary hover:text-ink-primary inline-flex items-center justify-center transition-colors"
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
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
              busy
                ? 'bg-brass/20 text-brass cursor-not-allowed'
                : canSubmit
                  ? 'bg-brass hover:bg-brass-hover text-[#141210]'
                  : 'text-brass/45 bg-transparent cursor-not-allowed'
            }`}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tier 2: Outer dock controls */}
      <div className="px-3.5 py-2 flex items-center justify-end gap-1.5 text-[12px]">
        {/* Mode Dropdown */}
        <div ref={modeMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((prev) => (prev === 'mode' ? null : 'mode'))}
            aria-expanded={openMenu === 'mode'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors"
          >
            {mode === 'ask' ? (
              <Hand className="w-3.5 h-3.5 text-ink-muted" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-ink-muted" />
            )}
            <span>{activeModeLabel}</span>
            <ChevronDown
              className={`w-3 h-3 text-ink-muted transition-transform duration-200 ${
                openMenu === 'mode' ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div
            role="listbox"
            aria-label="Pilih mode persetujuan"
            aria-hidden={openMenu !== 'mode'}
            className={`absolute right-0 bottom-full mb-2 w-[290px] rounded-xl bg-floating border border-hairline p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] z-40 flex flex-col gap-1.5 origin-bottom-right transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              openMenu === 'mode'
                ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 scale-95 translate-y-1.5 pointer-events-none'
            }`}
          >
            {MODE_OPTIONS.map((option) => {
              const selected = mode === option.id
              const ModeIcon = option.id === 'ask' ? Hand : Eye
              return (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  tabIndex={openMenu === 'mode' ? 0 : -1}
                  onClick={() => {
                    onChangeMode(option.id)
                    setOpenMenu(null)
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors flex items-start justify-between gap-2.5 ${
                    selected
                      ? 'bg-active text-ink-primary'
                      : 'hover:bg-white/[0.045] text-ink-secondary'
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

        {/* Direct Model Picker */}
        <div ref={modelMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((prev) => (prev === 'model' ? null : 'model'))}
            aria-expanded={openMenu === 'model'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors"
          >
            <ModelBrandLogo brand={selectedModel.brand} className="w-3.5 h-3.5 shrink-0" />
            <span>{selectedModel.label}</span>
            <ChevronDown
              className={`w-3 h-3 text-ink-muted transition-transform duration-200 ${
                openMenu === 'model' ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div
            role="listbox"
            aria-label="Pilih model AI"
            aria-hidden={openMenu !== 'model'}
            className={`absolute right-0 bottom-full mb-2 w-[300px] max-h-[300px] overflow-y-auto rounded-xl bg-floating border border-hairline p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] z-40 flex flex-col gap-1.5 origin-bottom-right transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              openMenu === 'model'
                ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 scale-95 translate-y-1.5 pointer-events-none'
            }`}
          >
            {modelList.map((modelOption) => {
              const selected = selectedModel.id === modelOption.id
              const subtitle =
                MODEL_DESCRIPTIONS[modelOption.id] ?? 'Asisten operasional & pencatatan lokal.'
              return (
                <button
                  key={modelOption.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  tabIndex={openMenu === 'model' ? 0 : -1}
                  onClick={() => {
                    onChangeModel(modelOption.id)
                    setOpenMenu(null)
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors flex items-start justify-between gap-2.5 ${
                    selected
                      ? 'bg-active text-ink-primary'
                      : 'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.045]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ModelBrandLogo brand={modelOption.brand} className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-ink-primary truncate">
                        {modelOption.label}
                      </div>
                      <div className="text-[11px] text-ink-muted leading-snug mt-0.5">
                        {subtitle}
                      </div>
                    </div>
                  </div>
                  {selected && <Check className="w-3.5 h-3.5 text-brass shrink-0 mt-0.5" />}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
