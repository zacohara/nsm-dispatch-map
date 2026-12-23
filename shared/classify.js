// What kind of calendar entry is this?
//
//   visit  a rep physically drives there (estimate appointment, site visit)
//   hold   the rep is unavailable (day off, WFH, "NO SITE VISITS", lunch)
//   call   desk work that happens to sit on the calendar ("Close - Smith")
//   crew   production work done by a sub ("Elite-Guardia job start")
//
// Only visits belong on a rep's route, and only visits and holds take up their
// time. Mixing the four is what made reps look booked when they were free and
// free when they were booked.

const SAYS_OFF = /\b(wfh|work(ing)? from home|pto|time[\s-]?off|days?[\s-]?off|vacation|out sick|sick day|out of (the )?(office|town)|unavailable|no (more )?(site[\s-]?visits?|estimates?|appointments?|appts?))\b/i
const APPOINTMENT = /\b(appointments?|appts?)\b/i
const ON_SITE = /\b(appointments?|appts?|site[\s-]?visits?|visits?|revisits?|meetings?|meet|walk[\s-]?throughs?|final walk|inspections?)\b/i
const DESK_WORK = /\b(send|call(ing)?|call[\s-]?back|text|e-?mail|follow[\s-]?up|decline|confirm|bid requests?)\b/i
const CREW_WORK = /\b(job start|project start|start date|start of work|job finish|finish job|delivery|install|wash)\b/i

export function classifyTask({ name, typeName, hasJob, startDate, endDate, startTime }) {
  const n = String(name || '')
  const type = String(typeName || '').toLowerCase()
  const timed = Boolean(startTime)
  const multiDay = Boolean(endDate && startDate && endDate > startDate)

  if (SAYS_OFF.test(n)) return 'hold'

  // JobTread entries with no job attached are reps blocking their own calendar,
  // unless someone booked an appointment before creating the job.
  if (!hasJob) return APPOINTMENT.test(n) ? 'visit' : 'hold'

  if (type.includes('estimate')) {
    if (APPOINTMENT.test(n)) return 'visit'
    if (DESK_WORK.test(n)) return 'call'
    return timed || /\b(estimate|visit)\b/i.test(n) ? 'visit' : 'call'
  }

  const onSite = timed && !multiDay && ON_SITE.test(n)
  if (type.includes('production')) return onSite ? 'visit' : 'crew'
  if (/close|collection|satisfaction/.test(type)) return onSite ? 'visit' : 'call'

  // Urgent, unknown or no type at all: go by the name, then by the shape.
  if (onSite) return 'visit'
  if (DESK_WORK.test(n) || /^close\b/i.test(n)) return 'call'
  if (CREW_WORK.test(n) || multiDay) return 'crew'
  if (timed) return 'visit'
  return type ? 'call' : 'crew'
}

// Time written in the title ("Estimate appointment 3pm - ...") in minutes, so it
// can be checked against the time actually set on the calendar.
export function timeInTitle(name) {
  const m = /\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i.exec(String(name || ''))
  if (!m) return null
  const h = Number(m[1])
  if (h < 1 || h > 12) return null
  return ((h % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0)) * 60 + Number(m[2] || 0)
}
