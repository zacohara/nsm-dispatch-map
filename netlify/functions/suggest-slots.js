// POST /api/suggest-slots { address, lat?, lng?, duration_hrs, rep_ids?, per_rep? }
import { json, serviceClient } from '../lib/http.js'
import { buildDrive } from '../lib/drive.js'
import { geocode } from '../lib/geocode.js'
import { addDays, chicagoNow, WINDOW_DAYS } from '../../shared/dates.js'
import { estimateDrive } from '../../shared/geo.js'
import { baseOf } from '../../shared/markets.js'
import { findOpenings, repDay, toSuggestion } from '../../shared/fit.js'

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  let body
  try { body = await req.json() } catch { return json({ error: 'Bad request' }, 400) }

  const address = String(body?.address || '').trim()
  if (address.length < 5) return json({ error: 'Enter a full address' }, 400)
  const hours = Math.min(8, Math.max(0.5, Number(body.duration_hrs) || 1))
  const token = process.env.VITE_MAPBOX_TOKEN || process.env.MAPBOX_TOKEN

  let lead = Number.isFinite(body.lat) && Number.isFinite(body.lng) ? { lat: body.lat, lng: body.lng, address } : null
  if (!lead) lead = await geocode(address, token)
  if (!lead) return json({ error: `Couldn't find "${address}". Add the city and state.` }, 404)

  try {
    const sb = serviceClient()
    const { date: today, minutes: nowMinutes } = chicagoNow()
    const end = addDays(today, WINDOW_DAYS - 1)
    const [repsRes, tasksRes] = await Promise.all([
      sb.from('dispatch_crews').select('id, name, market, home_lat, home_lng, priority_tier').eq('active', true),
      sb.from('dispatch_tasks')
        .select('id, crew_id, co_crew_ids, kind, scheduled_date, end_date, start_time, duration_hrs, lat, lng, job_name, job_address, task_description')
        .in('kind', ['visit', 'hold']).lte('scheduled_date', end).gte('end_date', today),
    ])
    if (repsRes.error) throw repsRes.error
    if (tasksRes.error) throw tasksRes.error

    const picked = Array.isArray(body.rep_ids) && body.rep_ids.length ? new Set(body.rep_ids.map(String)) : null
    const reps = repsRes.data.filter(r => !picked || picked.has(r.id))
    const tasks = tasksRes.data
    const search = {
      reps, tasks, lead, minutes: Math.round(hours * 60), today, nowMinutes, windowDays: WINDOW_DAYS,
      perRep: Boolean(body.per_rep),
    }

    // Shortlist on estimated distance, then re-time only those with real driving.
    const rough = findOpenings({ ...search, drive: estimateDrive })
    const byId = new Map(reps.map(r => [r.id, r]))
    const groups = rough.map(o => [
      baseOf(byId.get(o.rep_id)),
      ...repDay(o.rep_id, o.day, tasks).busy.filter(b => b.place).map(b => b.place),
    ])
    const drive = await buildDrive(lead, groups, token)
    const only = new Set(rough.map(o => `${o.rep_id}|${o.day}`))
    const final = findOpenings({ ...search, drive, only })

    return json({
      address: lead.address, lat: lead.lat, lng: lead.lng, duration_hrs: hours,
      per_rep: search.perRep, reps_considered: reps.length,
      suggestions: final.map(o => toSuggestion(o, tasks)),
    })
  } catch (err) {
    console.error('suggest failed', err)
    return json({ error: 'Search failed. Try again in a moment.' }, 500)
  }
}
