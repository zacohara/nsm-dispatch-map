export function haversineMiles(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 3959 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

// Straight-line distance understates real driving. Roads around Chicagoland run
// roughly 1.25x the crow-fly distance, at about 32 mph door to door.
export function estimateDrive(a, b) {
  const miles = haversineMiles(a, b) * 1.25
  return { miles, minutes: (miles / 32) * 60, live: false }
}
