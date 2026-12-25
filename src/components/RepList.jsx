import { useMemo, useState } from 'react'
import { isOnTask } from '../../shared/reps.js'
import { repDay } from '../../shared/fit.js'
import { routeStops, routeTotals } from '../lib/recommender'
import { byStart, fmtRange, fmtTime, sortReps } from '../lib/utils'
import Icon from './Icon'
import RepAvatar from './RepAvatar'

function TaskRow({ task, number, color, selected, warn, onClick }) {
  const hold = task.kind === 'hold'
  return (
    <button
      type="button" onClick={onClick} disabled={hold}
      className={[
        'w-full text-left rounded-md px-2 py-1.5 flex gap-2',
        hold ? 'hold-stripes' : selected ? 'bg-mortar-700' : 'hover:bg-mortar-800',
      ].join(' ')}
    >
      <span
        className={`w-5 h-5 mt-0.5 rounded-full grid place-items-center text-[11px] font-bold flex-shrink-0 ${hold ? 'text-amber-300' : 'text-white'}`}
        style={{ background: hold ? 'transparent' : number ? color : '#4d4a43' }}
      >{hold ? <Icon name="block" size={14} /> : number}</span>
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2 text-xs">
          <span className={`font-semibold truncate ${hold ? 'text-amber-200' : 'text-cream'}`}>
            {hold ? task.task_description : task.job_name}
          </span>
          <span className="text-mortar-300 whitespace-nowrap">{hold ? fmtRange(task) : fmtTime(task.start_time) || 'no time'}</span>
        </span>
        {!hold && <span className="block text-[11px] text-mortar-500 truncate">{task.job_address || 'No address'}</span>}
        {warn && <span className="block text-[11px] text-amber-300">{warn}</span>}
      </span>
    </button>
  )
}

export default function RepList({ reps, inactiveReps, dayTasks, day, alerts, loading, selectedRepId, onSelectRep, selectedTaskId, onSelectTask, footer }) {
  const [showFree, setShowFree] = useState(true)

  const { working, off, free, unassigned, others } = useMemo(() => {
    const cards = sortReps(reps).map(rep => {
      const mine = dayTasks.filter(t => isOnTask(t, rep.id)).sort(byStart)
      return {
        rep,
        visits: mine.filter(t => t.kind === 'visit'),
        holds: mine.filter(t => t.kind === 'hold'),
        calls: mine.filter(t => t.kind === 'call'),
        crewJobs: mine.filter(t => t.kind === 'crew'),
        out: repDay(rep.id, day, dayTasks).out,
        totals: routeTotals(rep, routeStops(rep.id, dayTasks)),
      }
    })
    const inactiveIds = new Set(inactiveReps.map(r => r.id))
    return {
      working: cards.filter(c => c.visits.length).sort((a, b) => b.visits.length - a.visits.length),
      off: cards.filter(c => !c.visits.length && c.out),
      free: cards.filter(c => !c.visits.length && !c.out),
      unassigned: dayTasks.filter(t => t.kind === 'visit' && !t.crew_id).sort(byStart),
      others: dayTasks.filter(t => t.kind === 'visit' && inactiveIds.has(t.crew_id)).sort(byStart),
    }
  }, [reps, inactiveReps, dayTasks, day])

  const warnFor = (t) => alerts.find(a => a.task.id === t.id)?.text
  const pick = (id) => onSelectTask(id === selectedTaskId ? null : id)

  const card = (c) => {
    const open = selectedRepId === c.rep.id
    const bits = []
    if (c.visits.length) bits.push(`${c.visits.length} visit${c.visits.length === 1 ? '' : 's'}`)
    if (c.visits.length && c.totals.miles) bits.push(`~${c.totals.miles} mi`)
    if (c.holds.length && !c.out) bits.push(`${c.holds.length} block${c.holds.length === 1 ? '' : 's'}`)
    if (c.calls.length) bits.push(`${c.calls.length} follow-up${c.calls.length === 1 ? '' : 's'}`)
    if (c.crewJobs.length) bits.push(`${c.crewJobs.length} crew job${c.crewJobs.length === 1 ? '' : 's'}`)
    const detail = [...c.visits, ...c.holds].sort(byStart)
    return (
      <li key={c.rep.id} className={`rounded-lg ${open ? 'bg-mortar-900' : ''}`}>
        <button
          type="button" aria-expanded={open} onClick={() => onSelectRep(open ? null : c.rep.id)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left rounded-lg hover:bg-mortar-800"
        >
          <RepAvatar rep={c.rep} size={32} ring={open} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-cream truncate">{c.rep.name}</span>
            <span className="block text-[11px] text-mortar-500 truncate">
              {bits.join(', ') || c.rep.home_town || c.rep.market}
            </span>
          </span>
          {c.out && c.visits.length > 0 && <span className="pill bg-amber-500/15 text-amber-300">Booked on day off</span>}
          <Icon name="chevron" size={14} className={`text-mortar-500 transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        {open && (
          <div className="px-2 pb-2 space-y-1">
            {detail.map(t => (
              <TaskRow
                key={t.id} task={t} color={c.rep.color} warn={warnFor(t)}
                number={t.kind === 'visit' ? c.visits.indexOf(t) + 1 : null}
                selected={t.id === selectedTaskId} onClick={() => pick(t.id)}
              />
            ))}
            {!detail.length && <p className="px-1 py-1 text-xs text-mortar-500">No visits booked this day.</p>}
          </div>
        )}
      </li>
    )
  }

  const plainGroup = (title, list, tone) => list.length > 0 && (
    <section className={`rounded-lg p-2 mb-2 ${tone}`}>
      <h3 className="text-xs font-semibold mb-1.5">{title}</h3>
      <div className="space-y-1">
        {list.map(t => (
          <TaskRow key={t.id} task={t} warn={warnFor(t)} selected={t.id === selectedTaskId} onClick={() => pick(t.id)} />
        ))}
      </div>
    </section>
  )

  // Same shape as the real list, so nothing jumps when it arrives.
  if (loading) {
    return (
      <div className="p-2 space-y-0.5" aria-busy="true" aria-label="Loading reps">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex items-center gap-2.5 px-2.5 py-2 h-[54px]">
            <span className="w-8 h-8 rounded-full bg-mortar-800" /><span className="h-3 rounded bg-mortar-800" style={{ width: 120 }} />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-2">
        {plainGroup(`${unassigned.length} visit${unassigned.length === 1 ? ' needs' : 's need'} a rep`, unassigned, 'bg-amber-500/10 text-amber-200')}
        {working.length > 0 && <ul className="space-y-0.5">{working.map(card)}</ul>}
        {free.length > 0 && (
          <section className="mt-3">
            <button type="button" onClick={() => setShowFree(v => !v)} aria-expanded={showFree}
              className="w-full flex items-center justify-between px-2.5 py-1 mb-1 text-xs font-semibold text-mortar-300 hover:text-cream">
              <span>Free this day ({free.length})</span><Icon name="chevron" size={14} className={`transition-transform ${showFree ? 'rotate-90' : ''}`} />
            </button>
            {showFree && <ul className="space-y-0.5">{free.map(card)}</ul>}
          </section>
        )}
        {off.length > 0 && (
          <section className="mt-3">
            <h3 className="px-2.5 py-1 mb-1 text-xs font-semibold text-mortar-300">Off this day ({off.length})</h3>
            <ul className="space-y-0.5">{off.map(card)}</ul>
          </section>
        )}
        <div className="mt-3">{plainGroup('Visits by people not in dispatch', others, 'text-mortar-300')}</div>
      </div>
      {footer}
    </div>
  )
}
