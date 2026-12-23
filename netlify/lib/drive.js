// Real driving distances from Mapbox, with a distance-based estimate as backup.
import { estimateDrive } from '../../shared/geo.js'

const MAX_POINTS = 25 // Mapbox Matrix limit per request
const key = (p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`

async function matrix(points, token) {
  const coords = points.map(p => `${p.lng},${p.lat}`).join(';')
  const r = await fetch(`https://api.mapbox.com/directions-matrix/v1/mapbox/driving/${coords}`
    + `?annotations=duration,distance&access_token=${token}`, { signal: AbortSignal.timeout(6000) })
  if (!r.ok) throw new Error(`Mapbox ${r.status}`)
  const data = await r.json()
  if (data.code !== 'Ok') throw new Error(`Mapbox ${data.code}`)
  return data
}

// `groups` is a list of point sets that need driving between each other (one per
// candidate opening). They are packed into as few requests as the limit allows.
export async function buildDrive(lead, groups, token) {
  if (!token) return estimateDrive
  const batches = []
  for (const group of groups) {
    const open = batches.find(b => new Set([...b.keys(), ...group.map(key)]).size <= MAX_POINTS)
    const batch = open || new Map([[key(lead), lead]])
    if (!open) batches.push(batch)
    for (const p of group) batch.set(key(p), p)
  }

  const pairs = new Map()
  await Promise.all(batches.slice(0, 6).map(async (batch) => {
    const points = [...batch.values()]
    if (points.length < 2) return
    try {
      const { durations, distances } = await matrix(points, token)
      points.forEach((a, i) => points.forEach((b, j) => {
        const s = durations?.[i]?.[j]
        const m = distances?.[i]?.[j]
        if (s != null && m != null) pairs.set(`${key(a)}>${key(b)}`, { miles: m / 1609.344, minutes: s / 60, live: true })
      }))
    } catch (err) {
      console.warn('drive times fell back to estimate:', err.message)
    }
  }))
  return (a, b) => pairs.get(`${key(a)}>${key(b)}`) || estimateDrive(a, b)
}
