import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Camera, Check, Loader2, Trash2, X } from 'lucide-react'
import type {
  BusinessProfileRecord,
  DatabaseSummary,
  SaveBusinessProfileInput
} from '@shared/db'

interface BusinessProfilePageProps {
  profile: BusinessProfileRecord
  dbSummary: DatabaseSummary | null
  onSave: (input: SaveBusinessProfileInput) => Promise<void>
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

function formatUpdatedAt(iso: string): string {
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(iso.trim())
    ? `${iso.trim().replace(' ', 'T')}Z`
    : iso
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function normalizeMethods(methods: string[]): string {
  return [...methods].sort().join('|')
}

async function resizeAvatarFile(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Gagal membaca file gambar.'))
      }
    }
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Format gambar tidak didukung.'))
    image.src = rawUrl
  })

  const maxSize = 256
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height, 1))
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return rawUrl

  ctx.drawImage(img, 0, 0, width, height)
  const webp = canvas.toDataURL('image/webp', 0.88)
  if (webp.startsWith('data:image/webp')) return webp
  return canvas.toDataURL('image/png')
}

export function BusinessProfilePage({ profile, dbSummary, onSave }: BusinessProfilePageProps) {
  const [businessName, setBusinessName] = useState(profile.businessName)
  const [businessType, setBusinessType] = useState(profile.businessType)
  const [paymentMethods, setPaymentMethods] = useState<string[]>(profile.paymentMethods)
  const [inventoryNotes, setInventoryNotes] = useState(profile.inventoryNotes)
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(profile.avatarDataUrl ?? null)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false)
  const [avatarDialogVisible, setAvatarDialogVisible] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!avatarDialogOpen) {
      setAvatarDialogVisible(false)
      return
    }
    const raf = requestAnimationFrame(() => setAvatarDialogVisible(true))
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAvatarDialogOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [avatarDialogOpen])

  useEffect(() => {
    setBusinessName(profile.businessName)
    setBusinessType(profile.businessType)
    setPaymentMethods(profile.paymentMethods)
    setInventoryNotes(profile.inventoryNotes)
    setAvatarDataUrl(profile.avatarDataUrl ?? null)
  }, [profile])

  const businessTypeOptions = useMemo(() => {
    const base = [...BUSINESS_TYPES] as string[]
    if (profile.businessType && !base.includes(profile.businessType)) {
      base.push(profile.businessType)
    }
    return base
  }, [profile.businessType])

  const trimmedName = businessName.trim()
  const trimmedNotes = inventoryNotes.trim()
  const isValid =
    trimmedName.length > 0 &&
    businessType.trim().length > 0 &&
    paymentMethods.length > 0 &&
    trimmedNotes.length > 0

  const isDirty =
    trimmedName !== profile.businessName.trim() ||
    businessType !== profile.businessType ||
    normalizeMethods(paymentMethods) !== normalizeMethods(profile.paymentMethods) ||
    trimmedNotes !== profile.inventoryNotes.trim() ||
    (avatarDataUrl ?? null) !== (profile.avatarDataUrl ?? null)

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || saving) return

    setSaveMessage(null)
    setErrorMessage(null)
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Pilih file gambar (PNG, JPG, atau WebP).')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Ukuran gambar maksimal 5 MB.')
      return
    }

    try {
      const resized = await resizeAvatarFile(file)
      setAvatarDataUrl(resized)
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : 'Gagal memproses foto profil.'
      )
    }
  }

  const togglePayment = (method: string) => {
    if (saving) return
    setSaveMessage(null)
    setErrorMessage(null)
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((item) => item !== method) : [...prev, method]
    )
  }

  const handleReset = () => {
    if (saving) return
    setBusinessName(profile.businessName)
    setBusinessType(profile.businessType)
    setPaymentMethods(profile.paymentMethods)
    setInventoryNotes(profile.inventoryNotes)
    setAvatarDataUrl(profile.avatarDataUrl ?? null)
    setSaveMessage(null)
    setErrorMessage(null)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !isValid || !isDirty) return

    setSaving(true)
    setSaveMessage(null)
    setErrorMessage(null)
    try {
      await onSave({
        businessName: trimmedName,
        businessType,
        paymentMethods,
        inventoryNotes: trimmedNotes,
        avatarDataUrl
      })
      setSaveMessage('Perubahan profil bisnis berhasil disimpan.')
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : 'Gagal menyimpan profil bisnis.'
      )
    } finally {
      setSaving(false)
    }
  }

  const initial = profile.businessName.trim().charAt(0).toUpperCase() || 'A'

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
      <div className="w-full max-w-[740px] mx-auto flex flex-col gap-6 pb-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleAvatarChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => setAvatarDialogOpen(true)}
              disabled={saving}
              title="Lihat atau ubah foto profil bisnis"
              className="group relative w-12 h-12 rounded-full overflow-hidden border border-brass/30 shrink-0 focus:outline-none focus:ring-2 focus:ring-brass/50"
            >
              {avatarDataUrl ? (
                <img
                  src={avatarDataUrl}
                  alt={profile.businessName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-brass/15 text-brass text-[17px] font-semibold flex items-center justify-center">
                  {initial}
                </div>
              )}
              <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-ink-primary">
                <Camera className="w-4 h-4" />
              </span>
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-[28px] leading-[1.1] font-normal tracking-[-0.015em] text-ink-primary">
                Profil Bisnis
              </h1>
              <p className="text-[13px] text-ink-secondary mt-0.5">
                Informasi usaha yang digunakan Astrolabe sebagai konteks operasional lokal
              </p>
            </div>
          </div>
        </header>

        {/* Summary Cards */}
        <section
          aria-label="Ringkasan data usaha lokal"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Transaksi Lokal
            </span>
            <span className="text-[20px] font-semibold text-ink-primary tabular-nums mt-0.5">
              {dbSummary?.transactions ?? 0} transaksi
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Stok &amp; Pemasok
            </span>
            <span className="text-[20px] font-semibold text-ink-primary tabular-nums mt-0.5">
              {dbSummary?.inventory ?? 0} SKU · {dbSummary?.suppliers ?? 0} pemasok
            </span>
          </div>

          <div className="rounded-2xl bg-floating border border-hairline p-4 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Arsip Dokumen
            </span>
            <span className="text-[20px] font-semibold text-ink-primary tabular-nums mt-0.5">
              {dbSummary?.documents ?? 0} dokumen
            </span>
          </div>
        </section>

        {/* Editable Form Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-floating border border-hairline p-5 shadow-[0_10px_28px_rgba(0,0,0,0.3)] flex flex-col gap-5"
        >
          <div>
            <label
              htmlFor="profile-business-name"
              className="block text-[12px] font-medium text-ink-secondary mb-2"
            >
              Nama Usaha
            </label>
            <input
              id="profile-business-name"
              type="text"
              value={businessName}
              onChange={(e) => {
                setBusinessName(e.target.value)
                setSaveMessage(null)
                setErrorMessage(null)
              }}
              placeholder="Contoh: Kedai Kopi Nusantara"
              disabled={saving}
              className="w-full rounded-xl bg-composer-inner border border-hairline px-3.5 py-2.5 text-[13.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-brass/60 transition-colors"
            />
          </div>

          <div>
            <span className="block text-[12px] font-medium text-ink-secondary mb-2">
              Bidang Usaha
            </span>
            <div className="flex flex-wrap gap-2">
              {businessTypeOptions.map((typeOption) => {
                const selected = businessType === typeOption
                return (
                  <button
                    key={typeOption}
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setBusinessType(typeOption)
                      setSaveMessage(null)
                      setErrorMessage(null)
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[12.5px] border transition-colors ${
                      selected
                        ? 'bg-brass/15 border-brass/50 text-ink-primary font-medium'
                        : 'bg-composer-inner border-hairline text-ink-secondary hover:text-ink-primary hover:bg-white/[0.04]'
                    }`}
                  >
                    {typeOption}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-ink-secondary mb-2">
              Metode Pembayaran
            </span>
            <div className="flex flex-wrap gap-2">
              {PAYMENT_OPTIONS.map((method) => {
                const selected = paymentMethods.includes(method)
                return (
                  <button
                    key={method}
                    type="button"
                    disabled={saving}
                    onClick={() => togglePayment(method)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] border transition-colors ${
                      selected
                        ? 'bg-brass/15 border-brass/50 text-ink-primary font-medium'
                        : 'bg-composer-inner border-hairline text-ink-secondary hover:text-ink-primary hover:bg-white/[0.04]'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5 text-brass shrink-0" />}
                    <span>{method}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-inventory-notes"
              className="block text-[12px] font-medium text-ink-secondary mb-2"
            >
              Bahan Baku &amp; Pemasok Rutin
            </label>
            <textarea
              id="profile-inventory-notes"
              rows={3}
              value={inventoryNotes}
              onChange={(e) => {
                setInventoryNotes(e.target.value)
                setSaveMessage(null)
                setErrorMessage(null)
              }}
              placeholder="Contoh: Biji kopi arabika dari Roastery Lokal, susu UHT dari distributor harian, kemasan cup 16oz..."
              disabled={saving}
              className="w-full rounded-xl bg-composer-inner border border-hairline px-3.5 py-2.5 text-[13.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-brass/60 transition-colors resize-none"
            />
          </div>

          <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="text-[12px] min-w-0">
              {errorMessage ? (
                <span className="text-red-400">{errorMessage}</span>
              ) : saveMessage ? (
                <span className="text-emerald-400">{saveMessage}</span>
              ) : (
                <span className="text-ink-muted">
                  Terakhir diperbarui: {formatUpdatedAt(profile.updatedAt)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isDirty && (
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={saving}
                  className="px-3.5 py-2 rounded-xl text-[12.5px] text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05] transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={!isValid || !isDirty || saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[12.5px] font-medium bg-brass text-[#1a140c] hover:bg-brass/90 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Perubahan</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {avatarDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto profil bisnis"
          className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${
            avatarDialogVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            onClick={() => setAvatarDialogOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <div
            className={`relative z-10 w-full max-w-[360px] rounded-2xl bg-floating border border-hairline p-5 shadow-[0_24px_64px_rgba(0,0,0,0.65)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              avatarDialogVisible ? 'scale-100 translate-y-0' : 'scale-95 translate-y-2'
            }`}
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="text-[14px] font-medium text-ink-primary">Foto Profil Bisnis</h2>
              <button
                type="button"
                onClick={() => setAvatarDialogOpen(false)}
                aria-label="Tutup pratinjau foto"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-5">
              <div className="w-40 h-40 rounded-full overflow-hidden border border-brass/35 shadow-[0_12px_32px_rgba(0,0,0,0.45)] flex items-center justify-center bg-brass/15">
                {avatarDataUrl ? (
                  <img
                    src={avatarDataUrl}
                    alt={profile.businessName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[48px] font-semibold text-brass">{initial}</span>
                )}
              </div>

              <div className="w-full flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-[12.5px] font-medium bg-brass text-[#1a140c] hover:bg-brass/90 transition-colors disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{avatarDataUrl ? 'Ganti Foto' : 'Pilih Foto'}</span>
                </button>

                {avatarDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarDataUrl(null)
                      setSaveMessage(null)
                      setErrorMessage(null)
                    }}
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] border border-hairline text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Foto</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
