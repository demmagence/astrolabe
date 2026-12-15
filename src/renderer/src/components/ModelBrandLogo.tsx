import type { ModelBrand } from '@shared/ipc'
import astrolabeLogo from '../assets/astrolabe-logo.png'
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
    <img src={astrolabeLogo} alt="" aria-hidden="true" className={`${className} object-contain`} />
  )
}
