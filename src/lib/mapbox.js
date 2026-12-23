const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN

export async function suggestAddresses(query, signal) {
  if (!TOKEN) return []
  const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`
    + `?access_token=${TOKEN}&autocomplete=true&country=us&limit=5&proximity=-87.6298,41.8781&types=address,poi`, { signal })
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
