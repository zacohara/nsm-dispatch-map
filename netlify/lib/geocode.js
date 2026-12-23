export async function geocode(query, token) {
  if (token) {
    try {
      const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`
        + `?access_token=${token}&country=us&limit=1&proximity=-87.6298,41.8781`, { signal: AbortSignal.timeout(6000) })
      const hit = r.ok ? (await r.json()).features?.[0] : null
      if (hit) return { lat: hit.center[1], lng: hit.center[0], address: hit.place_name.replace(/, United States$/, '') }
    } catch { /* try the backup */ }
  }
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`,
      { headers: { 'User-Agent': 'NorthShoreDispatch/1.0' }, signal: AbortSignal.timeout(6000) })
    const hit = r.ok ? (await r.json())[0] : null
    if (hit) return { lat: Number(hit.lat), lng: Number(hit.lon), address: query }
  } catch { /* give up */ }
  return null
}
