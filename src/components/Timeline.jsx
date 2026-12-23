import { useMemo } from 'react'
import { toMinutes } from '../../shared/dates.js'
import { isOnTask } from '../../shared/reps.js'
import { repDay } from '../../shared/fit.js'
import { fmtRange, sortReps } from '../lib/utils'
import RepAvatar from './RepAvatar'

const START = 7
const END = 19
const pct = (min) => ((Math.max(START * 60, Math.min(END * 60, min)) - START * 60) / ((END - START) * 60)) * 100
const HOURS = Array.from({ length: END - START }, (_, i) => START + i)

export default function Timeline({ reps, dayTasks, day, selectedRepId, onSelectRep, onSelectTask, slots }) {
  const rows = useMemo(() => sortReps(reps).map(rep => ({
    rep,
    tasks: dayTasks.filter(t => isOnTask(t, rep.id) && (t.kind === 'visit' || t.kind === 'hold')),
    out: repDay(rep.id, day, dayTasks).out,
    slot: slots.find(s => s.rep_id === rep.id && s.day === day),
  })).sort((a, b) => Number(Boolean(b.tasks.length)) - Number(Boolean(a.tasks.length))), [reps, dayTasks, day, slots])

  return (
    <div className="max-h-[34dvh] overflow-auto border-t border-mortar-800 bg-mortar-950">
      <div className="min-w-[720px]">
        <div className="sticky top-0 z-10 bg-mortar-950 flex border-b border-mortar-800 text-[11px] text-mortar-500">
          <div className="w-40 flex-shrink-0" />
          <div className="flex-1 relative h-6">
            {HOURS.map(h => (
              <span key={h} className="absolute top-1 pl-1 border-l border-mortar-800" style={{ left: `${pct(h * 60)}%` }}>
                {((h + 11) % 12) + 1}{h >= 12 ? 'p' : 'a'}
              </span>
            ))}
          </div>
        </div>
        {rows.map(({ rep, tasks, out, slot }) => (
          <div key={rep.id} className={`flex border-b border-mortar-800/60 ${selectedRepId === rep.id ? 'bg-mortar-900' : ''}`}>
            <button type="button" onClick={() => onSelectRep(selectedRepId === rep.id ? null : rep.id)}
              className="w-40 flex-shrink-0 px-2 py-1 flex items-center gap-2 text-left hover:bg-mortar-800/60">
              <RepAvatar rep={rep} size={22} />
              <span className="text-xs text-mortar-300 truncate">{rep.name}</span>
            </button>
            <div className="flex-1 relative h-8">
              {HOURS.map(h => <span key={h} className="absolute inset-y-0 border-l border-mortar-800/50" style={{ left: `${pct(h * 60)}%` }} />)}
              {out && <span className="absolute inset-y-1 inset-x-0 rounded hold-stripes border border-amber-500/40 text-[11px] text-amber-200 px-2 leading-6">Off</span>}
              {tasks.map(t => {
                const start = toMinutes(t.start_time)
                if (start == null && t.kind === 'hold') return null
                if (out && t.kind === 'hold') return null
                const left = start == null ? 0 : pct(start)
                const right = start == null ? 6 : pct(start + (Number(t.duration_hrs) || 1) * 60)
                const label = t.kind === 'hold' ? t.task_description : t.job_name
                return (
                  <button key={t.id} type="button" disabled={t.kind === 'hold'} onClick={() => onSelectTask(t.id)} title={`${label} · ${fmtRange(t)}`}
                    className={`absolute inset-y-1 rounded px-1.5 text-[11px] text-left truncate ${t.kind === 'hold' ? 'hold-stripes border border-amber-500/40 text-amber-200' : 'text-white font-semibold'}`}
                    style={{ left: `${left}%`, width: `${Math.max(1.5, right - left)}%`, background: t.kind === 'hold' ? undefined : rep.color, opacity: start == null ? 0.7 : 1 }}>
                    {start == null ? '?' : label}
                  </button>
                )
              })}
              {slot && (
                <span className="absolute inset-y-0.5 rounded border-2 border-dashed border-ns-300 bg-ns-400/25 pointer-events-none"
                  style={{ left: `${pct(slot.start_min)}%`, width: `${Math.max(1.5, pct(slot.end_min) - pct(slot.start_min))}%` }} title="Suggested opening" />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
