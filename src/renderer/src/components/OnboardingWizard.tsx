import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react'
import type { SaveBusinessProfileInput } from '@shared/db'
import astrolabeLogo from '../assets/astrolabe-logo.png'

interface OnboardingWizardProps {
  onComplete: (input: SaveBusinessProfileInput) => Promise<void>
  onExitComplete?: () => void
}

const BUSINESS_TYPES = [
  'Kedai Kopi & F&B',
  'Toko Ritel & Kelontong',
  'Konveksi & Fashion',
  'Jasa & Bengkel',
  'Lainnya'
] as const

const PAYMENT_OPTIONS = [
  'QRIS',
  'Kas Tunai',
  'Transfer Bank',
  'GoFood / GrabFood',
  'Marketplace',
  'Kartu Debit / EDC'
] as const

export function OnboardingWizard({ onComplete, onExitComplete }: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [renderedStep, setRenderedStep] = useState<1 | 2 | 3 | 4>(1)
  const [stepPhase, setStepPhase] = useState<'idle' | 'leaving' | 'entering'>('idle')
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward')
  const [businessName, setBusinessName] = useState('')
  const [businessType, setBusinessType] = useState<string>('')
  const [paymentMethods, setPaymentMethods] = useState<string[]>([])
  const [inventoryNotes, setInventoryNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [exiting, setExiting] = useState(false)
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current)
      }
      if (stepTimerRef.current) {
        clearTimeout(stepTimerRef.current)
      }
    }
  }, [])

  const trimmedName = businessName.trim()
  const trimmedNotes = inventoryNotes.trim()
  const canNextStep1 = trimmedName.length > 0 && businessType.length > 0
  const canNextStep2 = paymentMethods.length > 0
  const canNextStep3 = trimmedNotes.length > 0

  const goToStep = (nextStep: 1 | 2 | 3 | 4) => {
    if (exiting || saving || stepPhase === 'leaving' || nextStep === renderedStep) return
    if (stepTimerRef.current) {
      clearTimeout(stepTimerRef.current)
    }
    const nextDir = nextStep > renderedStep ? 'forward' : 'backward'
    setDirection(nextDir)
    setStep(nextStep)
    setStepPhase('leaving')
    stepTimerRef.current = setTimeout(() => {
      setRenderedStep(nextStep)
      setStepPhase('entering')
      stepTimerRef.current = setTimeout(() => {
        setStepPhase('idle')
      }, 480)
    }, 280)
  }

  const togglePayment = (method: string) => {
    if (exiting || saving) return
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((item) => item !== method) : [...prev, method]
    )
  }

  const handleFinish = async () => {
    if (saving || exiting || !canNextStep1 || !canNextStep2 || !canNextStep3) return
    setSaving(true)
    try {
      await onComplete({
        businessName: trimmedName,
        businessType,
        paymentMethods,
        inventoryNotes: trimmedNotes
      })
      setSaving(false)
      setExiting(true)
      exitTimerRef.current = setTimeout(() => {
        onExitComplete?.()
      }, 700)
    } catch {
      setSaving(false)
    }
  }

  const stepAnimClass =
    stepPhase === 'leaving'
      ? direction === 'forward'
        ? 'animate-step-out-left'
        : 'animate-step-out-right'
      : stepPhase === 'entering'
        ? direction === 'forward'
          ? 'animate-step-in-right'
          : 'animate-step-in-left'
        : ''

  return (
    <div
      className={`fixed inset-0 z-50 overflow-y-auto overflow-x-hidden flex flex-col text-ink-primary ${
        exiting ? 'pointer-events-none' : ''
      }`}
    >
      {/* Top Bar — enters from top on mount, glides upward and disappears on completion */}
      <header
        className={`relative z-10 w-full max-w-[920px] mx-auto px-6 pt-6 pb-4 flex items-center justify-between gap-4 shrink-0 ${
          exiting ? 'animate-onboarding-header-exit' : 'animate-onboarding-header-enter'
        }`}
      >
        <div className="inline-flex items-center gap-2.5">
          <img src={astrolabeLogo} alt="Astrolabe" className="w-6 h-6 object-contain shrink-0" />
          <span className="font-display text-[19px] leading-none tracking-[-0.015em] text-ink-primary">
            Astrolabe
          </span>
        </div>

        <div className="flex items-center gap-1.5" aria-label={`Langkah ${step} dari 4`}>
          {[1, 2, 3, 4].map((index) => (
            <span
              key={index}
              className={`h-[3px] rounded-full transition-all duration-500 ease-out ${
                index <= step ? 'w-6 bg-brass' : 'w-4 bg-composer-border'
              }`}
            />
          ))}
        </div>
      </header>

      {/* Main Centered Fixed-Height Container — fades in on mount, fades out on completion */}
      <main
        className={`relative z-10 flex-1 flex items-center justify-center px-6 py-6 ${
          exiting ? 'animate-onboarding-body-exit' : 'animate-onboarding-body-enter'
        }`}
      >
        <div className="w-full max-w-[540px] min-h-[450px] flex flex-col justify-between gap-6">
          {/* Animated Step Content Area */}
          <div key={`${renderedStep}-${stepPhase === 'leaving' ? 'out' : 'in'}`} className={`flex-1 flex flex-col gap-6 ${stepAnimClass}`}>
            {renderedStep === 1 && (
              <>
                <div>
                  <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.15] tracking-[-0.02em] font-normal text-ink-primary">
                    Usaha apa yang sedang kamu jalankan?
                  </h1>
                  <p className="text-[13.5px] leading-relaxed text-ink-secondary mt-3">
                    Astrolabe memulai dari basis data lokal yang bersih. Ceritakan tentang usahamu
                    agar asisten memahami konteks pencatatanmu.
                  </p>
                </div>

                <div className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="onboarding-business-name"
                      className="text-[12.5px] text-ink-secondary"
                    >
                      Nama Usaha
                    </label>
                    <input
                      id="onboarding-business-name"
                      type="text"
                      value={businessName}
                      onChange={(event) => setBusinessName(event.target.value)}
                      placeholder="Contoh: Toko Kue Harapan, Warung Sari Rasa"
                      maxLength={80}
                      autoFocus
                      className="w-full rounded-xl bg-composer-inner border border-composer-border px-4 py-3 text-[13.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-brass/60 transition-colors"
                    />
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <span className="text-[12.5px] text-ink-secondary">Bidang Usaha</span>
                    <div className="flex flex-wrap gap-2">
                      {BUSINESS_TYPES.map((typeOption) => {
                        const active = businessType === typeOption
                        return (
                          <button
                            key={typeOption}
                            type="button"
                            onClick={() => setBusinessType(typeOption)}
                            className={`px-3.5 py-2 rounded-xl text-[12.5px] font-medium border transition-colors ${
                              active
                                ? 'bg-brass/15 border-brass text-brass'
                                : 'bg-floating border-hairline text-ink-secondary hover:text-ink-primary hover:border-composer-border'
                            }`}
                          >
                            {typeOption}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}

            {renderedStep === 2 && (
              <>
                <div>
                  <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.15] tracking-[-0.02em] font-normal text-ink-primary">
                    Bagaimana pelanggan membayar di {trimmedName}?
                  </h1>
                  <p className="text-[13.5px] leading-relaxed text-ink-secondary mt-3">
                    Pilih satu atau lebih kanal pembayaran utama agar Astrolabe mengenali format
                    mutasi dan rekonsiliasi kas harianmu.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  {PAYMENT_OPTIONS.map((option) => {
                    const selected = paymentMethods.includes(option)
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => togglePayment(option)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-[12.5px] font-medium border transition-colors ${
                          selected
                            ? 'bg-brass/15 border-brass text-brass'
                            : 'bg-floating border-hairline text-ink-secondary hover:text-ink-primary hover:border-composer-border'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>{option}</span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}

            {renderedStep === 3 && (
              <>
                <div>
                  <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.15] tracking-[-0.02em] font-normal text-ink-primary">
                    Bahan baku &amp; pemasok apa yang rutin dipantau?
                  </h1>
                  <p className="text-[13.5px] leading-relaxed text-ink-secondary mt-3">
                    Tuliskan bahan baku atau barang dagangan beserta pemasok utamanya agar asisten
                    dapat membantu pemantauan stok dan draf pesanan.
                  </p>
                </div>

                <textarea
                  rows={5}
                  value={inventoryNotes}
                  onChange={(event) => setInventoryNotes(event.target.value)}
                  placeholder="Contoh: Tepung terigu (Distributor Bahan Kue), Kemasan dus (Percetakan Lokal), Gula pasir (Toko Grosir)"
                  maxLength={500}
                  autoFocus
                  className="w-full resize-none rounded-2xl bg-composer-inner border border-composer-border px-4 py-3.5 text-[13.5px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-brass/60 transition-colors"
                />
              </>
            )}

            {renderedStep === 4 && (
              <>
                <div>
                  <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.15] tracking-[-0.02em] font-normal text-ink-primary">
                    Tinjau profil usahamu
                  </h1>
                  <p className="text-[13.5px] leading-relaxed text-ink-secondary mt-3">
                    Pastikan rincian usaha sudah sesuai sebelum mulai mencatat dan menganalisis
                    bersama Astrolabe.
                  </p>
                </div>

                <div className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_14px_36px_rgba(0,0,0,0.4)] flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                        Nama Usaha
                      </div>
                      <div className="text-[14px] font-medium text-ink-primary mt-1">
                        {trimmedName}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                        Bidang Usaha
                      </div>
                      <div className="text-[14px] font-medium text-ink-primary mt-1">
                        {businessType}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-hairline">
                    <div className="text-[11px] uppercase tracking-[0.06em] text-ink-muted mb-2">
                      Kanal Pembayaran
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {paymentMethods.map((method) => (
                        <span
                          key={method}
                          className="px-2.5 py-1 rounded-lg bg-composer-inner border border-composer-border text-[12px] text-ink-secondary"
                        >
                          {method}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-hairline">
                    <div className="text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                      Bahan Baku &amp; Pemasok
                    </div>
                    <div className="text-[13px] leading-relaxed text-ink-secondary mt-1">
                      {trimmedNotes}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Fixed Bottom Navigation Footer — consistent position across all 4 steps */}
          <div className="pt-4 border-t border-hairline/60 flex items-center justify-between gap-3 shrink-0">
            <div>
              {renderedStep > 1 && (
                <button
                  type="button"
                  onClick={() => goToStep((renderedStep - 1) as 1 | 2 | 3)}
                  disabled={saving || stepPhase === 'leaving'}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-floating border border-hairline hover:bg-active text-[13px] text-ink-secondary hover:text-ink-primary transition-colors disabled:opacity-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali</span>
                </button>
              )}
            </div>

            <div>
              {renderedStep === 1 && (
                <button
                  type="button"
                  onClick={() => goToStep(2)}
                  disabled={!canNextStep1 || stepPhase === 'leaving'}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[13px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Lanjut</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {renderedStep === 2 && (
                <button
                  type="button"
                  onClick={() => goToStep(3)}
                  disabled={!canNextStep2 || stepPhase === 'leaving'}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[13px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Lanjut</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {renderedStep === 3 && (
                <button
                  type="button"
                  onClick={() => goToStep(4)}
                  disabled={!canNextStep3 || stepPhase === 'leaving'}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[13px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Tinjau Profil</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {renderedStep === 4 && (
                <button
                  type="button"
                  onClick={() => void handleFinish()}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brass hover:bg-brass-hover text-[#141210] text-[13px] font-semibold transition-colors disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <span>Mulai Gunakan Astrolabe</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
