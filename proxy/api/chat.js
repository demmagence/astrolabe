import {
  checkRateLimit,
  getApiKey,
  getLiveModels,
  isOriginAllowed,
  setCors,
  UPSTREAM_URLS,
  validateChatPayload,
  verifyClientAccess
} from './_catalog.js'

const ASTROLABE_AUTO_MODEL_ID = 'astrolabe-auto'
const UPSTREAM_TIMEOUT_MS = 18_000

export default async function handler(req, res) {
  setCors(req, res)
  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: 'Origin tidak diizinkan.' })
  }
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung.' })

  const access = verifyClientAccess(req)
  if (!access.ok) {
    return res.status(access.status).json({ error: access.error })
  }

  const rate = checkRateLimit(req, { bucket: 'chat', limit: 20, windowMs: 60_000 })
  res.setHeader('X-RateLimit-Limit', String(rate.limit))
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining))
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec))
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' })
  }

  const body = req.body
  const validation = validateChatPayload(req, body)
  if (!validation.ok) {
    return res.status(validation.status).json({ error: validation.error })
  }

  const available = await getLiveModels()
  if (available.length === 0) {
    return res.status(503).json({ error: 'Layanan AI belum dikonfigurasi.' })
  }

  const isAuto = !body.model || body.model === ASTROLABE_AUTO_MODEL_ID
  let candidates
  if (isAuto) {
    candidates = available
  } else {
    const requested = available.find((m) => m.id === body.model)
    if (!requested) {
      return res.status(400).json({ error: 'Model yang dipilih tidak tersedia.' })
    }
    candidates = [requested]
  }

  const maxTokens = Math.min(
    typeof body.max_tokens === 'number' && body.max_tokens > 0 ? body.max_tokens : 1500,
    2048
  )
  const rawTemp = typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? body.temperature : 0.3
  const temperature = Math.min(1, Math.max(0, rawTemp))

  let lastStatus = 502
  let lastError = 'Layanan AI tidak merespons.'

  for (const candidate of candidates) {
    const apiKey = getApiKey(candidate.upstream)
    if (!apiKey) continue
    const endpoint = UPSTREAM_URLS[candidate.upstream]
    const payload = {
      model: candidate.upstreamModel,
      messages: body.messages,
      temperature,
      max_tokens: maxTokens
    }
    if (Array.isArray(body.tools) && body.tools.length > 0) {
      payload.tools = body.tools
      if (body.tool_choice) {
        payload.tool_choice = body.tool_choice
      }
    }

    try {
      const upstreamRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
      })

      const responseText = await upstreamRes.text()
      if (upstreamRes.ok) {
        const parsed = JSON.parse(responseText)
        return res.status(200).json({ ...parsed, _resolvedModel: candidate.id })
      }

      lastStatus = upstreamRes.status
      lastError = responseText.slice(0, 300)

      if (
        candidates.length > 1 &&
        (upstreamRes.status === 404 ||
          upstreamRes.status === 429 ||
          upstreamRes.status === 503 ||
          upstreamRes.status >= 500)
      ) {
        continue
      }
      return res.status(upstreamRes.status).json({ error: lastError })
    } catch (err) {
      lastStatus = 502
      lastError = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.'
    }
  }

  return res.status(lastStatus).json({ error: lastError })
}
