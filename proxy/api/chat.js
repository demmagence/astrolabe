import { getApiKey, getLiveModels, setCors, UPSTREAM_URLS } from './_catalog.js'

export default async function handler(req, res) {
  setCors(res)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung.' })

  const body = req.body
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return res.status(400).json({ error: 'Pesan tidak boleh kosong.' })
  }

  const available = await getLiveModels()
  if (available.length === 0) {
    return res.status(503).json({ error: 'Layanan AI belum dikonfigurasi.' })
  }

  const requested = available.find((m) => m.id === body.model)
  const candidates = requested
    ? [requested, ...available.filter((m) => m.id !== requested.id)]
    : available

  const maxTokens = Math.min(
    typeof body.max_tokens === 'number' && body.max_tokens > 0 ? body.max_tokens : 1500,
    2048
  )

  let lastStatus = 502
  let lastError = 'Layanan AI tidak merespons.'

  for (const candidate of candidates) {
    const apiKey = getApiKey(candidate.upstream)
    if (!apiKey) continue
    const endpoint = UPSTREAM_URLS[candidate.upstream]
    const payload = {
      model: candidate.upstreamModel,
      messages: body.messages,
      temperature: typeof body.temperature === 'number' ? body.temperature : 0.3,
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
        body: JSON.stringify(payload)
      })

      const responseText = await upstreamRes.text()
      if (upstreamRes.ok) {
        const parsed = JSON.parse(responseText)
        return res.status(200).json({ ...parsed, _resolvedModel: candidate.id })
      }

      lastStatus = upstreamRes.status
      lastError = responseText.slice(0, 300)

      if (
        upstreamRes.status === 404 ||
        upstreamRes.status === 429 ||
        upstreamRes.status === 503 ||
        upstreamRes.status >= 500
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
