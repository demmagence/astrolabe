export const UPSTREAM_URLS = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions'
}

const CURATED_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    brand: 'google',
    upstream: 'gemini',
    upstreamModel: 'gemini-3.5-flash-lite'
  },
  {
    id: 'openai/gpt-oss-120b',
    label: 'GPT OSS 120B',
    brand: 'openai',
    upstream: 'groq',
    upstreamModel: 'openai/gpt-oss-120b'
  },
  {
    id: 'qwen/qwen3.8-27b',
    label: 'Qwen 3.8 27B',
    brand: 'qwen',
    upstream: 'groq',
    upstreamModel: 'qwen/qwen3.8-27b'
  }
]

export function getApiKey(upstream) {
  if (upstream === 'gemini') return process.env.GEMINI_API_KEY
  if (upstream === 'groq') return process.env.GROQ_API_KEY
  return undefined
}

export function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

export async function getLiveModels() {
  return CURATED_MODELS.filter((m) => Boolean(getApiKey(m.upstream)))
}
