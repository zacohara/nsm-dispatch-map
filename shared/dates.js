// All dispatch dates are Chicago wall-clock dates. The office, the reps and
// JobTread's start times are all Central, so "today" must not depend on the
// server (UTC) or on where the person looking at the screen happens to be.
export const TIME_ZONE = 'America/Chicago'

// Planning window in days, today included. Single source of truth for the sync,
// the day strip and the fit search.
export const WINDOW_DAYS = 14

export function chicagoNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type) => parts.find(p => p.type === type)?.value
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  }
}

export function todayISO(now) {
  return chicagoNow(now).date
}

// Pure calendar math on YYYY-MM-DD, done in UTC so DST can't shift a day.
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(fromISO, toISO) {
  return Math.round((Date.parse(`${toISO}T00:00:00Z`) - Date.parse(`${fromISO}T00:00:00Z`)) / 86400000)
}

export function weekday(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay() // 0 = Sunday
}

export function isWeekend(iso) {
  const d = weekday(iso)
  return d === 0 || d === 6
}

// "08:30:00.000" or "08:30" -> 510. null when missing or malformed.
export function toMinutes(hhmm) {
  if (!hhmm) return null
  const [h, m] = String(hhmm).split(':').map(Number)
  if (!Number.isFinite(h)) return null
  return h * 60 + (Number.isFinite(m) ? m : 0)
}

export function fmtMinutes(mins) {
  const h = Math.floor(mins / 60) % 24
  const m = Math.round(mins % 60)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`
}

// Which part of the planning window a day falls in, relative to `today`.
export function dayBucket(iso, today) {
  const diff = daysBetween(today, iso)
  if (diff < 0) return null
  if (diff === 0) return 'today'
  return diff <= 3 ? 'next3' : 'later'
}

// A task covers a day when the day is inside [scheduled_date, end_date].
export function coversDay(task, day) {
  return task.scheduled_date <= day && (task.end_date || task.scheduled_date) >= day
}

// Days nobody should be booked on.
export function holidayName(iso) {
  const [, m, d] = iso.split('-').map(Number)
  const dow = weekday(iso)
  if (m === 1 && d === 1) return "New Year's Day"
  if (m === 5 && dow === 1 && d >= 25) return 'Memorial Day'
  if (m === 7 && d === 4) return 'July 4th'
  if (m === 9 && dow === 1 && d <= 7) return 'Labor Day'
  if (m === 11 && dow === 4 && d >= 22 && d <= 28) return 'Thanksgiving'
  if (m === 12 && d === 25) return 'Christmas'
  return null
}
