import type { ModelBrand } from '@shared/ipc'
import geminiLogo from '../assets/models/gemini.svg'
import openaiLogo from '../assets/models/openai.svg'
import qwenLogo from '../assets/models/qwen.svg'

interface ModelBrandLogoProps {
  brand?: ModelBrand
  className?: string
}

export function ModelBrandLogo({
  brand = 'astrolabe',
  className = 'w-4 h-4 shrink-0'
}: ModelBrandLogoProps) {
  if (brand === 'google') {
    return <img src={geminiLogo} alt="" aria-hidden="true" className={`${className} object-contain`} />
  }
  if (brand === 'openai') {
    return <img src={openaiLogo} alt="" aria-hidden="true" className={`${className} object-contain`} />
  }
  if (brand === 'qwen') {
    return <img src={qwenLogo} alt="" aria-hidden="true" className={`${className} object-contain`} />
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="7.5" stroke="#D09B48" strokeWidth="1.7" />
      <ellipse cx="12" cy="12" rx="9.5" ry="3.2" stroke="#D09B48" strokeWidth="1.4" />
      <path d="M12 4.5v15" stroke="#D09B48" strokeWidth="1.4" />
      <circle cx="12" cy="4.2" r="1.4" stroke="#D09B48" strokeWidth="1.3" />
    </svg>
  )
}
