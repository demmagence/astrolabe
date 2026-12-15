import astrolabeLogo from '../assets/astrolabe-logo.png'

interface HomeWelcomeProps {
  onOpenLocalInfo?: () => void
}

export function HomeWelcome(_props: HomeWelcomeProps) {
  return (
    <div className="w-full max-w-[700px] mb-6 px-1">
      <div className="flex items-center gap-3.5">
        <img
          src={astrolabeLogo}
          alt="Astrolabe"
          className="w-7 h-7 object-contain shrink-0"
        />

        <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.15] tracking-[-0.02em] font-normal text-ink-primary translate-y-[1px]">
          Mari bereskan catatan hari ini
        </h1>
      </div>

      <div className="pl-[42px] mt-1.5">
        <a
          href="https://astrolabe.demmagence.biz.id"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-[13px] text-ink-muted hover:text-ink-secondary transition-colors underline decoration-ink-muted/40 underline-offset-4 text-left"
        >
          Pelajari cara kerja lokal &amp; persetujuan Astrolabe.
        </a>
      </div>
    </div>
  )
}
