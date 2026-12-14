import { getLiveModels, setCors } from './_catalog.js'

export default async function handler(req, res) {
  setCors(res)
  if (req.method === 'OPTIONS') return res.status(204).end()
  const models = (await getLiveModels()).map(({ id, label, brand }) => ({ id, label, brand }))
  return res.status(200).json({ models })
}
