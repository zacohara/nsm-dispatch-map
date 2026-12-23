import { fmtLongDate, fmtTime, jobUrl } from '../lib/utils'

const LABEL = {
  'unassigned': 'Needs a rep', 'no-time': 'No time', 'no-address': 'No address', 'time-mismatch': "Times don't match",
  'overlap': 'Double-booked', 'blocked-time': 'Booked over blocked time', 'day-off': 'Booked on a day off', 'tight-drive': 'Not enough drive time',
}

export default function AttentionPanel({ alerts, reps, onOpen, onClose }) {
  const days = [...new Set(alerts.map(a => a.day))]
  return (
    <section className="flex flex-col h-full" aria-label="Appointments to check">
      <header className="panel-head">
        <h2 className="panel-title">Appointments to check</h2>
        <button type="button" onClick={onClose} className="icon-btn" aria-label="Close">✕</button>
      </header>
      <div className="flex-1 overflow-y-auto p-3">
        {!alerts.length && <p className="text-sm text-mortar-300 text-center py-8">Nothing to fix in the next two weeks.</p>}
        {days.map(day => (
          <div key={day} className="mb-4">
            <h3 className="text-xs font-semibold text-mortar-300 mb-1.5">{fmtLongDate(day)}</h3>
            <ul className="space-y-1.5">
              {alerts.filter(a => a.day === day).map(a => {
                const rep = reps.find(r => r.id === a.task.crew_id)
                return (
                  <li key={a.id} className="rounded-lg border border-mortar-800 bg-mortar-950 p-2.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-xs font-bold text-amber-300">{LABEL[a.type]}</span>
                      <span className="text-xs text-mortar-300 whitespace-nowrap">{fmtTime(a.task.start_time)}</span>
                    </div>
                    <div className="text-sm font-semibold text-cream">{a.task.job_name}</div>
                    <div className="text-xs text-mortar-300">{a.text}</div>
                    <div className="text-xs text-mortar-500 truncate">
                      {[rep?.name, a.task.job_address].filter(Boolean).join(' · ')}
                    </div>
                    <div className="flex gap-4 mt-1.5 text-xs">
                      <button type="button" className="link" onClick={() => onOpen(a)}>Show on map</button>
                      {a.task.jt_job_id && <a className="link" href={jobUrl(a.task.jt_job_id)} target="_blank" rel="noopener noreferrer">Fix in JobTread ↗</a>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
