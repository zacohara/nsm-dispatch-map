// The day, market, rep and open panel live in the address, so a shared link or
// a refresh opens the same view.
export const readView = () => Object.fromEntries(new URLSearchParams(window.location.search))

export function writeView(view) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(view)) if (v) params.set(k, v)
  const next = `${window.location.pathname}${params.size ? `?${params}` : ''}`
  if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, '', next)
}
