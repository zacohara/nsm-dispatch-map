// Things on the calendar that will turn into a missed or double-booked
// appointment if nobody looks at them.

import { fmtMinutes, toMinutes, addDays, WINDOW_DAYS } from './dates.js'
import { timeInTitle } from './classify.js'
import { repDay } from './fit.js'
import { haversineMiles } from './geo.js'

export function findAlerts({ tasks, reps, today, days = WINDOW_DAYS }) {
  const alerts = []
  const live = tasks.filter(t => t.kind === 'visit' && t.status !== 'completed')
  const add = (type, task, text, extra = {}) =>
    alerts.push({ id: `${type}-${task.id}-${extra.other?.id || ''}`, type, day: task.scheduled_date, task, text, ...extra })

  for (const t of live) {
    if (t.scheduled_date < today) continue
    if (!t.crew_id) add('unassigned', t, 'No rep assigned')
    const start = toMinutes(t.start_time)
    if (start == null) add('no-time', t, 'No time set')
    if (t.lat == null || t.lng == null) add('no-address', t, 'No mapped address')
    const titled = timeInTitle(t.task_description)
    if (start != null && titled != null && titled !== start) {
      add('time-mismatch', t, `Title says ${fmtMinutes(titled)}, calendar says ${fmtMinutes(start)}`)
    }
  }

  for (const rep of reps) {
    for (let i = 0; i < days; i++) {
      const day = addDays(today, i)
      const { busy, out } = repDay(rep.id, day, tasks)
      const visits = busy.filter(b => b.task.kind === 'visit' && b.task.status !== 'completed')
      if (out) {
        for (const v of visits) add('day-off', v.task, `${rep.name} is marked off this day`, { rep })
        continue
      }
      for (let k = 1; k < busy.length; k++) {
        const b = busy[k]
        // Check against everything still running, not just the entry before it.
        const clashes = busy.slice(0, k).filter(a => a.end > b.start
          && (a.task.kind === 'visit' || b.task.kind === 'visit'))
        for (const a of clashes) {
          const [visit, other] = b.task.kind === 'visit' ? [b.task, a.task] : [a.task, b.task]
          add(other.kind === 'hold' ? 'blocked-time' : 'overlap', visit, other.kind === 'hold'
            ? `${rep.name} has "${other.task_description}" then`
            : `${rep.name} also has ${other.job_name} at ${fmtMinutes(toMinutes(other.start_time))}`, { rep, other, day })
        }
        const a = busy[k - 1]
        if (!clashes.length && a.place && b.place) {
          const miles = haversineMiles(a.place, b.place) * 1.25
          // Hour-long slots booked back to back are normal and usually finish early,
          // so only flag a drive that can't work even with half an hour of slack.
          const needed = (miles / 40) * 60
          if (needed > b.start - a.end + 30) {
            add('tight-drive', b.task, `${Math.round(miles)} mi from the previous stop with ${b.start - a.end} min between`, { rep, other: a.task, day })
          }
        }
      }
    }
  }
  return alerts.sort((a, b) => a.day.localeCompare(b.day)
    || (a.task.start_time || '').localeCompare(b.task.start_time || ''))
}
