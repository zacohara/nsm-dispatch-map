// Boxes are [[south, west], [north, east]].
export const MARKETS = {
  chicago:      { label: 'Chicago',      short: 'CHI', bounds: [[41.15, -89.30], [42.50, -86.90]], hub: { lat: 41.8781, lng: -87.6298 } },
  milwaukee:    { label: 'Milwaukee',    short: 'MKE', bounds: [[42.50, -89.00], [44.00, -87.40]], hub: { lat: 43.0389, lng: -87.9065 } },
  indianapolis: { label: 'Indianapolis', short: 'IND', bounds: [[39.20, -87.00], [40.40, -85.30]], hub: { lat: 39.7684, lng: -86.1581 } },
  fortwayne:    { label: 'Fort Wayne',   short: 'FTW', bounds: [[40.60, -85.80], [41.70, -84.60]], hub: { lat: 41.0793, lng: -85.1394 } },
  dallas:       { label: 'Dallas',       short: 'DAL', bounds: [[31.90, -98.20], [33.80, -95.90]], hub: { lat: 32.7767, lng: -96.7970 } },
}

export function marketOf(lat, lng) {
  if (lat == null || lng == null) return null
  for (const [key, m] of Object.entries(MARKETS)) {
    const [[s, w], [n, e]] = m.bounds
    if (lat >= s && lat < n && lng >= w && lng < e) return key
  }
  return null
}

export function marketKeyFromLabel(label) {
  const wanted = String(label || '').toLowerCase().replace(/\s+/g, '')
  return MARKETS[wanted] ? wanted : null
}

// Where a rep starts the day: their home base, or their market's center when no
// home is on file. `approx` tells the screen to say so.
export function baseOf(rep) {
  if (rep?.home_lat != null && rep?.home_lng != null) {
    return { lat: rep.home_lat, lng: rep.home_lng, approx: false }
  }
  const hub = MARKETS[marketKeyFromLabel(rep?.market) || 'chicago'].hub
  return { ...hub, approx: true }
}
