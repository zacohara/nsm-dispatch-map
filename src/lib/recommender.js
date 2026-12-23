import { estimateDrive } from '../../shared/geo.js'
import { repDay, visitMinutes } from '../../shared/fit.js'
import { isOnTask } from '../../shared/reps.js'
import { toMinutes } from '../../shared/dates.js'
import { byStart } from './utils.js'

const home = (rep) => (rep?.home_lat != null && rep?.home_lng != null ? { lat: rep.home_lat, lng: rep.home_lng } : null)

export const routeStops = (repId, dayTasks) =>
  dayTasks.filter(t => t.kind === 'visit' && t.lat != null && isOnTask(t, repId)).sort(byStart)

// Home, each stop in order, home again.
export function routeTotals(rep, stops) {
  const base = home(rep)
  const points = [...(base ? [base] : []), ...stops, ...(base ? [base] : [])]
  let miles = 0
  let minutes = 0
  for (let i = 1; i < points.length; i++) {
    const leg = estimateDrive(points[i - 1], points[i])
    miles += leg.miles
    minutes += leg.minutes
  }
  return stops.length ? { miles: Math.round(miles), minutes: Math.round(minutes) } : { miles: 0, minutes: 0 }
}

// Appointments another rep could take the same day, at the same time, for less
// total driving. Only offered when that rep is actually free then.
export function findSwaps(reps, dayTasks, day) {
  const based = reps.filter(home)
  const miles = new Map(based.map(r => [r.id, routeTotals(r, routeStops(r.id, dayTasks)).miles]))
  const ideas = []
  for (const task of dayTasks) {
    if (task.kind !== 'visit' || task.lat == null || task.status === 'completed' || task.co_crew_ids?.length) continue
    const from = based.find(r => r.id === task.crew_id)
    const start = toMinutes(task.start_time)
    if (!from || start == null) continue
    const end = start + visitMinutes(task)
    let best = null
    for (const to of based) {
      if (to.id === from.id) continue
      const { busy, out } = repDay(to.id, day, dayTasks)
      if (out || busy.some(b => start < b.end + 15 && end + 15 > b.start)) continue
      const without = routeTotals(from, routeStops(from.id, dayTasks).filter(t => t.id !== task.id)).miles
      const withIt = routeTotals(to, [...routeStops(to.id, dayTasks), task].sort(byStart)).miles
      const saved = miles.get(from.id) + miles.get(to.id) - without - withIt
      if (saved >= 10 && (!best || saved > best.saved)) best = { task, from, to, saved: Math.round(saved) }
    }
    if (best) ideas.push(best)
  }
  return ideas.sort((a, b) => b.saved - a.saved).slice(0, 5)
}
