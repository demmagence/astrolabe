import { setCors } from './_catalog.js'

export default function handler(req, res) {
  setCors(req, res)
  if (req.method === 'OPTIONS') return res.status(204).end()
  return res.status(200).json({ ok: true })
}
