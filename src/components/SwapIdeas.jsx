import { useMemo, useState } from 'react'
import { findSwaps } from '../lib/recommender'
import { fmtTime, jobUrl } from '../lib/utils'

export default function SwapIdeas({ reps, dayTasks, day }) {
  const [open, setOpen] = useState(false)
  const ideas = useMemo(() => findSwaps(reps, dayTasks, day), [reps, dayTasks, day])
  if (!ideas.length) return null
  const total = ideas.reduce((n, i) => n + i.saved, 0)
  return (
    <div className="border-t border-mortar-800 bg-mortar-900">
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        className="w-full px-3 py-2.5 text-left text-xs font-semibold text-emerald-300 hover:bg-mortar-800 flex justify-between">
        <span>{ideas.length} swap idea{ideas.length === 1 ? '' : 's'} · up to {total} mi saved</span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <ul className="max-h-64 overflow-y-auto px-2 pb-2 space-y-1.5">
          {ideas.map(({ task, from, to, saved }) => (
            <li key={task.id} className="rounded-md border border-mortar-800 bg-mortar-950 p-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="font-semibold text-cream truncate">{fmtTime(task.start_time)} {task.job_name}</span>
                <span className="text-emerald-300 font-semibold whitespace-nowrap">{saved} mi</span>
              </div>
              <div className="text-mortar-300 mt-0.5">{from.name} to <strong className="text-cream">{to.name}</strong>, who is free then</div>
              {task.jt_job_id && <a className="link" href={jobUrl(task.jt_job_id)} target="_blank" rel="noopener noreferrer">Reassign in JobTread ↗</a>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
