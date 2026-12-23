// Finds real openings for a new lead: a time the rep is actually free, that they
// can actually drive to, ranked by how much driving it adds to their day.

import { addDays, coversDay, dayBucket, fmtMinutes, holidayName, isWeekend, toMinutes } from './dates.js'
import { isOnTask } from './reps.js'
import { baseOf } from './markets.js'

export const WORK_START = 8 * 60
export const WORK_END = 17 * 60
const USUAL_FIRST = 9 * 60       // first estimate on an otherwise empty day
const MORNING_BLOCK = 9 * 60 + 30 // a hold starting by now means no early visit either
const LEAVE_HOME = 7 * 60       // earliest a rep sets off
const SAME_DAY_NOTICE = 60      // minutes of notice needed for a slot today
const STEP = 30                 // offer slots on the half hour
const FULL_DAY_HOLD = 6 * 60    // a hold this long means the rep is out
const MAX_ADDED_MILES = 120     // past this, the rep is in the wrong city
const TIER_BIAS = { 1: -8, 2: 0, 3: 8 }
const WEEKEND_PENALTY = 25
const PER_DAY_OUT = 0.75        // speed to lead: sooner wins close calls

const roundUp = (n) => Math.ceil(n / STEP) * STEP
const roundDown = (n) => Math.floor(n / STEP) * STEP
const hasPlace = (t) => t.lat != null && t.lng != null

export function visitMinutes(task) {
  return Math.max(30, Math.round((Number(task.duration_hrs) || 1) * 60))
}

export function repDay(repId, day, tasks) {
  const mine = tasks.filter(t => isOnTask(t, repId) && coversDay(t, day))
  const busy = []
  const untimed = []
  let out = false
  for (const t of mine) {
    if (t.kind !== 'visit' && t.kind !== 'hold') continue
    const start = toMinutes(t.start_time)
    if (start == null) {
      if (t.kind === 'hold') out = true
      else untimed.push(t)
      continue
    }
    const end = start + visitMinutes(t)
    if (t.kind === 'hold' && end - start >= FULL_DAY_HOLD) out = true
    busy.push({ start, end, task: t, place: t.kind === 'visit' && hasPlace(t) ? t : null })
  }
  busy.sort((a, b) => a.start - b.start || a.end - b.end)
  return { busy, untimed, out }
}

// Every workable opening for one rep on one day.
export function openingsFor({ rep, day, today, nowMinutes, tasks, lead, minutes, drive }) {
  const { busy, untimed, out } = repDay(rep.id, day, tasks)
  if (out || holidayName(day)) return []
  const base = baseOf(rep)
  const openings = []

  for (let i = 0; i <= busy.length; i++) {
    const before = busy.slice(0, i)
    const next = busy[i] || null
    if (!before.length && next?.task.kind === 'hold' && next.start <= MORNING_BLOCK) continue
    const prevPlace = [...before].reverse().find(b => b.place)?.place || null
    const nextPlace = busy.slice(i).find(b => b.place)?.place || null
    const from = prevPlace || base
    const to = nextPlace || base

    const legIn = drive(from, lead)
    const legOut = drive(lead, to)

    let earliest = before.length
      ? Math.max(...before.map(b => b.end)) + legIn.minutes
      : Math.max(WORK_START, LEAVE_HOME + legIn.minutes)
    earliest = Math.max(earliest, WORK_START)
    if (day === today) earliest = Math.max(earliest, nowMinutes + Math.max(SAME_DAY_NOTICE, legIn.minutes))
    earliest = roundUp(earliest)

    // Leave time to reach the next stop. A hold has no address, so just finish first.
    const latest = roundDown(
      (next ? next.start - (next.place ? legOut.minutes : 0) : WORK_END) - minutes
    )
    if (earliest > Math.min(latest, WORK_END - minutes)) continue

    const direct = prevPlace || nextPlace ? drive(from, to) : { miles: 0, minutes: 0, live: true }
    const addedMiles = Math.max(0, legIn.miles + legOut.miles - direct.miles)
    const addedMinutes = Math.max(0, legIn.minutes + legOut.minutes - direct.minutes)
    if (addedMiles > MAX_ADDED_MILES) continue

    const latestStart = Math.min(latest, WORK_END - minutes)
    let start = earliest
    if (!before.length) {
      // Right before the first stop rather than leaving a hole in the day, or at
      // the usual first-appointment time when the day is empty.
      start = next?.place ? latestStart : Math.min(latestStart, Math.max(earliest, USUAL_FIRST))
    }

    openings.push({
      rep_id: rep.id,
      day,
      start_min: start,
      end_min: start + minutes,
      earliest_min: earliest,
      latest_min: latestStart,
      after: before.length ? before[before.length - 1].task : null,
      before: next?.task || null,
      insert_index: before.filter(b => b.place).length,
      added_miles: addedMiles,
      added_minutes: addedMinutes,
      live: Boolean(legIn.live && legOut.live && direct.live),
      base_approx: base.approx && (!prevPlace || !nextPlace),
      untimed: untimed.length,
    })
  }
  return openings
}

export function rankOf(opening, rep, today) {
  const daysOut = Math.round((Date.parse(opening.day) - Date.parse(today)) / 86400000)
  return opening.added_miles
    + (TIER_BIAS[rep.priority_tier] ?? 0)
    + daysOut * PER_DAY_OUT
    + (isWeekend(opening.day) ? WEEKEND_PENALTY : 0)
}

// Best opening per rep per day, then a shortlist that keeps every part of the
// window represented so "4+ days" is never empty just because today was closer.
export function findOpenings({ reps, tasks, lead, minutes, today, nowMinutes, windowDays, drive, perRep = false, only = null }) {
  const best = []
  for (const rep of reps) {
    for (let i = 0; i < windowDays; i++) {
      const day = addDays(today, i)
      if (only && !only.has(`${rep.id}|${day}`)) continue
      const ranked = openingsFor({ rep, day, today, nowMinutes, tasks, lead, minutes, drive })
        .map(o => ({ ...o, rank: rankOf(o, rep, today), bucket: dayBucket(day, today) }))
        .sort((a, b) => a.rank - b.rank)
      if (ranked[0]) best.push(ranked[0])
    }
  }
  best.sort((a, b) => a.rank - b.rank || a.day.localeCompare(b.day))

  const taken = new Map()
  const bucketCount = {}
  return best.filter(o => {
    const key = `${o.rep_id}|${o.bucket}`
    const mine = taken.get(key) || 0
    if (mine >= (perRep ? 3 : 2)) return false
    if (!perRep && (bucketCount[o.bucket] || 0) >= 6) return false
    taken.set(key, mine + 1)
    bucketCount[o.bucket] = (bucketCount[o.bucket] || 0) + 1
    return true
  })
}

export function describeOpening(o) {
  const name = (t) => t.kind === 'hold' ? (t.task_description || 'a hold') : (t.job_name || 'a stop')
  if (o.after && o.before) return `Between ${name(o.after)} and ${name(o.before)}`
  if (o.before) return `Before ${name(o.before)}`
  if (o.after) return `After ${name(o.after)}`
  return 'Nothing else booked that day'
}

export function toSuggestion(o, tasks) {
  const stops = repDay(o.rep_id, o.day, tasks).busy.filter(b => b.place).map(b => b.task)
  return {
    rep_id: o.rep_id,
    day: o.day,
    bucket: o.bucket,
    slot_start: fmtMinutes(o.start_min),
    slot_end: fmtMinutes(o.end_min),
    start_min: o.start_min,
    end_min: o.end_min,
    // How late the appointment could start and still work, for flexible customers.
    flex_until: o.latest_min > o.earliest_min
      ? { from: fmtMinutes(o.earliest_min), to: fmtMinutes(o.latest_min) } : null,
    where: describeOpening(o),
    insert_index: o.insert_index,
    added_miles: Math.round(o.added_miles * 10) / 10,
    added_drive_min: Math.round(o.added_minutes),
    live_drive: o.live,
    base_approx: o.base_approx,
    untimed: o.untimed,
    rank: Math.round(o.rank * 10) / 10,
    day_stops: stops.map(s => ({
      id: s.id, job_name: s.job_name, job_address: s.job_address,
      lat: s.lat, lng: s.lng, start_time: s.start_time,
    })),
  }
}
