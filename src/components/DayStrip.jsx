import { useEffect, useRef } from 'react'
import { addDays, holidayName, isWeekend, WINDOW_DAYS } from '../../shared/dates.js'
import { fmtMonthDay, fmtWeekday } from '../lib/utils'

export default function DayStrip({ today, date, onChange, visitCounts, alertCounts, loading }) {
  const selectedRef = useRef(null)
  useEffect(() => { selectedRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [date])

  return (
    <nav aria-label="Day" className="flex gap-1.5 overflow-x-auto px-3 py-2 border-b border-mortar-800 bg-mortar-900/60">
      {Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(today, i)).map((d, i) => {
        const selected = d === date
        const visits = visitCounts[d] || 0
        const alerts = alertCounts[d] || 0
        return (
          <button
            key={d} ref={selected ? selectedRef : null} type="button" onClick={() => onChange(d)}
            aria-current={selected ? 'date' : undefined}
            className={[
              'relative flex flex-col items-center min-w-[72px] flex-1 px-2 py-1.5 rounded-lg transition-colors',
              selected ? 'bg-mortar-700 text-cream'
                : isWeekend(d) ? 'text-mortar-500 hover:bg-mortar-800' : 'text-mortar-300 hover:bg-mortar-800',
            ].join(' ')}
          >
            <span className="text-xs font-semibold">{i === 0 ? 'Today' : fmtWeekday(d)}</span>
            <span className="text-sm font-bold whitespace-nowrap leading-tight">{fmtMonthDay(d)}</span>
            <span className={`text-[11px] whitespace-nowrap ${visits && !loading ? 'text-cream font-semibold' : 'text-mortar-500'}`}>
              {loading ? '\u00a0' : visits ? `${visits} visit${visits === 1 ? '' : 's'}` : holidayName(d) || <span aria-label="No visits">0</span>}
            </span>
            {alerts > 0 && (
              <span
                className="absolute top-0 right-0 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-mortar-950 text-[11px] font-bold grid place-items-center"
                title={`${alerts} to check`}
              >{alerts}</span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
