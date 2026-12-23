import { fmtMinutes, toMinutes } from '../../shared/dates.js'

// Order reps appear in when nothing else separates them. New reps fall in the middle.
const REP_ORDER = {
  'rep-les-ohara': 10, 'rep-luke-bergman': 30, 'rep-jace-ohara': 40, 'rep-carlos-celleri': 50,
  'rep-frankie-perez': 60, 'rep-roman': 70, 'rep-wilmar-hernandez': 80, 'rep-stephen-riley': 90,
  'rep-erick-macias': 999,
}

export function sortReps(reps) {
  return [...reps].sort((a, b) =>
    (REP_ORDER[a.id] ?? 95) - (REP_ORDER[b.id] ?? 95) || (a.name || '').localeCompare(b.name || ''))
}

export function initials(name) {
  return (name || '?').split(' ').filter(w => /^[a-z]/i.test(w)).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

const parts = (iso, opts) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts })
export const fmtWeekday = (iso) => parts(iso, { weekday: 'short' })
export const fmtMonthDay = (iso) => parts(iso, { month: 'short', day: 'numeric' })
export const fmtLongDate = (iso) => parts(iso, { weekday: 'long', month: 'long', day: 'numeric' })
export const fmtShortDate = (iso) => parts(iso, { weekday: 'short', month: 'short', day: 'numeric' })

export const fmtTime = (hhmm) => {
  const m = toMinutes(hhmm)
  return m == null ? '' : fmtMinutes(m)
}

export function fmtRange(task) {
  const start = toMinutes(task.start_time)
  if (start == null) return task.kind === 'hold' ? 'All day' : 'No time set'
  return `${fmtMinutes(start)} - ${fmtMinutes(start + Math.round((Number(task.duration_hrs) || 1) * 60))}`
}

export function timeAgo(iso, now = Date.now()) {
  if (!iso) return 'never'
  const mins = Math.floor((now - Date.parse(iso)) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 1440) return `${Math.floor(mins / 60)} hr ago`
  const days = Math.floor(mins / 1440)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

export const jobUrl = (jobId) => (jobId ? `https://app.jobtread.com/jobs/${jobId}` : null)

export const typeLabel = (category) => String(category || 'Uncategorized').replace(/^\d+\s*/, '')

export const byStart = (a, b) =>
  (toMinutes(a.start_time) ?? 9999) - (toMinutes(b.start_time) ?? 9999) || (a.job_name || '').localeCompare(b.job_name || '')
