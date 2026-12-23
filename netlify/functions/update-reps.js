// POST /api/update-reps { updates: [{ id, active?, priority_tier?, home_town?, market? }] }
import { json, serviceClient } from '../lib/http.js'
import { geocode } from '../lib/geocode.js'
import { MARKETS } from '../../shared/markets.js'

const MARKET_LABELS = Object.values(MARKETS).map(m => m.label)

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  let body
  try { body = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
  const updates = Array.isArray(body?.updates) ? body.updates : []
  if (!updates.length || updates.length > 60) return json({ error: 'Nothing to update' }, 400)

  const token = process.env.VITE_MAPBOX_TOKEN || process.env.MAPBOX_TOKEN
  const ready = []
  for (const u of updates) {
    if (typeof u?.id !== 'string') return json({ error: 'Bad request' }, 400)
    const patch = {}
    if ('active' in u) patch.active = Boolean(u.active)
    if ('priority_tier' in u) {
      if (![1, 2, 3].includes(u.priority_tier)) return json({ error: 'Bad priority' }, 400)
      patch.priority_tier = u.priority_tier
    }
    if ('market' in u) {
      if (!MARKET_LABELS.includes(u.market)) return json({ error: 'Unknown market' }, 400)
      patch.market = u.market
    }
    if ('home_town' in u) {
      const town = String(u.home_town || '').trim().slice(0, 80)
      if (!town) Object.assign(patch, { home_town: null, home_lat: null, home_lng: null })
      else {
        const hit = await geocode(town, token)
        if (!hit) return json({ error: `Couldn't find "${town}". Try "Town, ST".` }, 400)
        Object.assign(patch, { home_town: town, home_lat: hit.lat, home_lng: hit.lng })
      }
    }
    if (Object.keys(patch).length) ready.push([u.id, patch])
  }

  const sb = serviceClient()
  for (const [id, patch] of ready) {
    const { error } = await sb.from('dispatch_crews').update(patch).eq('id', id)
    if (error) return json({ error: error.message }, 500)
  }
  return json({ ok: true, updated: ready.length })
}
