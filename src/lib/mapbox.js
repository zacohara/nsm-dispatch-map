export const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN

export async function suggestAddresses(query, signal) {
  if (!MAPBOX_TOKEN) return []
  const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`
    + `?access_token=${MAPBOX_TOKEN}&autocomplete=true&country=us&limit=5&proximity=-87.6298,41.8781&types=address,poi`, { signal })
  if (!r.ok) throw new Error(`Mapbox ${r.status}`)
  return ((await r.json()).features || []).map(f => ({
    id: f.id,
    address: f.place_name.replace(/, United States$/, ''),
    street: [f.address, f.text].filter(Boolean).join(' '),
    area: (f.context || []).filter(c => /^(place|region|postcode)/.test(c.id)).map(c => c.text).join(', '),
    lat: f.center[1],
    lng: f.center[0],
  }))
}

// One best match for text that wasn't picked from the list. Null when not found.
export async function findPlace(query) {
  if (MAPBOX_TOKEN) {
    const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`
      + `?access_token=${MAPBOX_TOKEN}&country=us&limit=1&proximity=-87.6298,41.8781`)
    if (!r.ok) throw new Error('Address lookup is down. Try again in a moment.')
    const hit = (await r.json()).features?.[0]
    // Mapbox always returns something; a low score means it's guessing.
    if (!hit || hit.relevance < 0.6) return null
    return { address: hit.place_name.replace(/, United States$/, ''), lat: hit.center[1], lng: hit.center[0] }
  }
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`)
  const hit = r.ok ? (await r.json())[0] : null
  return hit ? { address: query, lat: Number(hit.lat), lng: Number(hit.lon) } : null
}
