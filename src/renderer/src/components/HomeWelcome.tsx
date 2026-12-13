import { ShieldCheck } from 'lucide-react'
import astrolabeLogo from '../assets/astrolabe-logo.png'

interface HomeWelcomeProps {
  onOpenLocalInfo: () => void
}

export function HomeWelcome({ onOpenLocalInfo }: HomeWelcomeProps) {
  return (
    <div className="flex flex-col items-center text-center gap-3.5 mb-7 px-4">
      <img
        src={astrolabeLogo}
        alt="Astrolabe"
        className="w-11 h-11 object-contain"
      />

      <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.18] tracking-[-0.02em] font-normal text-ink-primary">
        Mari bereskan catatan hari ini
      </h1>

      <button
        type="button"
        onClick={onOpenLocalInfo}
        className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-muted hover:text-ink-secondary transition-colors underline decoration-hairline underline-offset-4"
      >
        <ShieldCheck className="w-3.5 h-3.5 text-teal-light shrink-0" />
        <span>Data tersimpan lokal &amp; setiap aksi butuh persetujuan</span>
      </button>
    </div>
  )
}
