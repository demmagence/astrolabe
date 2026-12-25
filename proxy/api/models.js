import { checkRateLimit, getLiveModels, isOriginAllowed, setCors } from './_catalog.js'

export default async function handler(req, res) {
  setCors(req, res)
  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: 'Origin tidak diizinkan.' })
  }
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method tidak didukung.' })

  const rate = checkRateLimit(req, { bucket: 'models', limit: 60, windowMs: 60_000 })
  res.setHeader('X-RateLimit-Limit', String(rate.limit))
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining))
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec))
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' })
  }

  const models = (await getLiveModels()).map(({ id, label, brand }) => ({ id, label, brand }))
  return res.status(200).json({ models })
}
