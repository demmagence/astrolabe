import { FileText, PackageCheck, RefreshCw, Sparkles } from 'lucide-react'

interface QuickWorkflowChipsProps {
  disabled?: boolean
  onSelectPrompt: (prompt: string) => void
}

const QUICK_WORKFLOWS = [
  {
    id: 'daily-brief',
    label: 'Ringkasan Usaha Hari Ini',
    icon: Sparkles,
    iconClass: 'text-brass',
    prompt:
      'Berikan ringkasan kondisi usaha hari ini: cek saldo kas dan penjualan, transaksi QRIS yang masih perlu ditinjau, serta bahan baku yang stoknya menipis beserta prioritas tindakan.'
  },
  {
    id: 'reconcile-qris',
    label: 'Rekonsiliasi Mutasi QRIS',
    icon: RefreshCw,
    iconClass: 'text-[#6FA6A2]',
    prompt:
      'Tolong rekonsiliasi file mutasi QRIS ini dengan catatan kasir lokal, pisahkan transaksi PENDING, lalu ajukan penyesuaiannya ke antrean persetujuan.'
  },
  {
    id: 'restock-po',
    label: 'Cek Stok & Susun PO',
    icon: PackageCheck,
    iconClass: 'text-brass',
    prompt:
      'Periksa stok bahan baku yang menipis di bawah batas minimum, lalu susun draf Purchase Order per pemasok ke antrean persetujuan.'
  },
  {
    id: 'export-pl-pdf',
    label: 'Laporan Laba Rugi PDF',
    icon: FileText,
    iconClass: 'text-[#6FA6A2]',
    prompt:
      'Siapkan ekspor PDF laporan laba rugi berbasis kas terbaru ke antrean persetujuan.'
  }
] as const

export function QuickWorkflowChips({
  disabled = false,
  onSelectPrompt
}: QuickWorkflowChipsProps) {
  return (
    <div
      className="w-full max-w-[700px] mt-3.5 flex flex-wrap items-center justify-center gap-2"
      aria-label="Alur kerja cepat"
    >
      {QUICK_WORKFLOWS.map((item) => {
        const Icon = item.icon
        return (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectPrompt(item.prompt)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-composer-inner/80 hover:bg-composer-inner border border-composer-border/80 hover:border-brass/40 text-[12.5px] text-ink-secondary hover:text-ink-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconClass}`} />
            <span>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
