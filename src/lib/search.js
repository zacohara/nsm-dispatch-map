import { chicagoNow, WINDOW_DAYS } from '../../shared/dates.js'
import { buildDrive } from '../../shared/drive.js'
import { findOpenings, repDay, toSuggestion } from '../../shared/fit.js'
import { estimateDrive } from '../../shared/geo.js'
import { baseOf } from '../../shared/markets.js'
import { findPlace, MAPBOX_TOKEN } from './mapbox.js'

// Best openings for a lead, worked out from the calendar already on screen.
export async function searchOpenings({ place, text, hours, repIds, reps, tasks }) {
  const lead = place || await findPlace(text)
  if (!lead) throw new Error(`Couldn't find "${text}". Add the city and state.`)

  const { date: today, minutes: nowMinutes } = chicagoNow()
  const pool = repIds.length ? reps.filter(r => repIds.includes(r.id)) : reps
  const search = {
    reps: pool, tasks, lead, minutes: Math.round(hours * 60), today, nowMinutes, windowDays: WINDOW_DAYS, perRep: repIds.length > 0,
  }

  // Shortlist on estimated distance, then re-time only those with real driving.
  const rough = findOpenings({ ...search, drive: estimateDrive })
  const byId = new Map(pool.map(r => [r.id, r]))
  const drive = await buildDrive(lead, rough.map(o => [
    baseOf(byId.get(o.rep_id)),
    ...repDay(o.rep_id, o.day, tasks).busy.filter(b => b.place).map(b => b.place),
  ]), MAPBOX_TOKEN)
  const final = findOpenings({ ...search, drive, only: new Set(rough.map(o => `${o.rep_id}|${o.day}`)) })

  return {
    address: lead.address, lat: lead.lat, lng: lead.lng, duration_hrs: hours, per_rep: search.perRep,
    suggestions: final.map(o => toSuggestion(o, tasks)),
  }
}
