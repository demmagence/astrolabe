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

const DEFAULT_ALLOWED_ORIGINS = [
  'https://astrolabe.demmagence.biz.id',
  'http://localhost:3000',
  'http://localhost:5173'
]

const ALLOWED_ROLES = new Set(['system', 'user', 'assistant', 'tool'])
const MAX_PAYLOAD_BYTES = 100_000
const MAX_MESSAGES = 40
const MAX_MESSAGE_CONTENT_CHARS = 24_000
const MAX_TOTAL_CONTENT_CHARS = 80_000
const MAX_TOOLS = 16

const rateLimitStore = new Map()

function getAllowedOrigins() {
  const configured = process.env.ALLOWED_ORIGINS
  if (!configured || !configured.trim()) return DEFAULT_ALLOWED_ORIGINS
  return configured
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim()
  }
  const realIp = req.headers?.['x-real-ip']
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim()
  }
  return req.socket?.remoteAddress || 'unknown'
}

export function getApiKey(upstream) {
  if (upstream === 'gemini') return process.env.GEMINI_API_KEY
  if (upstream === 'groq') return process.env.GROQ_API_KEY
  return undefined
}

export function isOriginAllowed(req) {
  const origin = req.headers?.origin
  if (!origin) return true
  return getAllowedOrigins().includes(origin)
}

export function setCors(req, res) {
  const origin = req.headers?.origin
  if (origin && getAllowedOrigins().includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Astrolabe-Client, X-Astrolabe-Version, X-Astrolabe-Token'
  )
}

export function verifyClientAccess(req) {
  const requiredToken = process.env.ASTROLABE_CLIENT_TOKEN
  if (requiredToken) {
    const providedToken = req.headers?.['x-astrolabe-token']
    if (providedToken !== requiredToken) {
      return { ok: false, status: 401, error: 'Token klien tidak valid.' }
    }
  }

  if (process.env.ASTROLABE_REQUIRE_CLIENT_HEADER !== 'false') {
    const clientHeader = req.headers?.['x-astrolabe-client']
    if (clientHeader !== 'astrolabe-desktop') {
      return { ok: false, status: 403, error: 'Klien tidak dikenali.' }
    }
  }

  return { ok: true }
}

export function checkRateLimit(req, { bucket, limit, windowMs }) {
  const now = Date.now()
  const cutoff = now - windowMs
  const key = `${bucket}:${getClientIp(req)}`

  if (rateLimitStore.size > 500) {
    for (const [entryKey, entryTimestamps] of rateLimitStore.entries()) {
      const fresh = entryTimestamps.filter((ts) => ts > cutoff)
      if (fresh.length === 0) {
        rateLimitStore.delete(entryKey)
      } else {
        rateLimitStore.set(entryKey, fresh)
      }
    }
  }

  const timestamps = (rateLimitStore.get(key) || []).filter((ts) => ts > cutoff)
  if (timestamps.length >= limit) {
    const oldest = timestamps[0]
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    rateLimitStore.set(key, timestamps)
    return { allowed: false, limit, remaining: 0, retryAfterSec }
  }

  timestamps.push(now)
  rateLimitStore.set(key, timestamps)
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - timestamps.length),
    retryAfterSec: 0
  }
}

export function validateChatPayload(req, body) {
  const contentLengthHeader = req.headers?.['content-length']
  const contentLength =
    typeof contentLengthHeader === 'string' ? Number(contentLengthHeader) : Number(contentLengthHeader)
  if (Number.isFinite(contentLength) && contentLength > MAX_PAYLOAD_BYTES) {
    return { ok: false, status: 413, error: 'Ukuran payload melebihi batas 100 KB.' }
  }

  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Format payload tidak valid.' }
  }

  let serializedBytes = 0
  try {
    serializedBytes = Buffer.byteLength(JSON.stringify(body), 'utf8')
  } catch {
    return { ok: false, status: 400, error: 'Format payload tidak valid.' }
  }
  if (serializedBytes > MAX_PAYLOAD_BYTES) {
    return { ok: false, status: 413, error: 'Ukuran payload melebihi batas 100 KB.' }
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return { ok: false, status: 400, error: 'Pesan tidak boleh kosong.' }
  }
  if (body.messages.length > MAX_MESSAGES) {
    return {
      ok: false,
      status: 400,
      error: `Jumlah pesan melebihi batas maksimal ${MAX_MESSAGES}.`
    }
  }

  let totalContentChars = 0
  for (const message of body.messages) {
    if (!message || typeof message !== 'object' || !ALLOWED_ROLES.has(message.role)) {
      return { ok: false, status: 400, error: 'Peran pesan (role) tidak valid.' }
    }
    if (typeof message.content === 'string') {
      if (message.content.length > MAX_MESSAGE_CONTENT_CHARS) {
        return {
          ok: false,
          status: 400,
          error: `Isi pesan melebihi batas ${MAX_MESSAGE_CONTENT_CHARS} karakter.`
        }
      }
      totalContentChars += message.content.length
    }
  }
  if (totalContentChars > MAX_TOTAL_CONTENT_CHARS) {
    return {
      ok: false,
      status: 400,
      error: `Total isi pesan melebihi batas ${MAX_TOTAL_CONTENT_CHARS} karakter.`
    }
  }

  if (body.tools !== undefined) {
    if (!Array.isArray(body.tools) || body.tools.length > MAX_TOOLS) {
      return {
        ok: false,
        status: 400,
        error: `Daftar tools tidak valid atau melebihi batas ${MAX_TOOLS}.`
      }
    }
  }

  return { ok: true }
}

export async function getLiveModels() {
  return CURATED_MODELS.filter((m) => Boolean(getApiKey(m.upstream)))
}
