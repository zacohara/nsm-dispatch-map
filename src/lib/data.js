import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { addDays, WINDOW_DAYS } from '../../shared/dates.js'

const TASK_COLUMNS = 'id, jt_job_id, job_name, job_address, lat, lng, scheduled_date, end_date, start_time, duration_hrs, '
  + 'crew_id, co_crew_ids, kind, status, task_description, task_category, task_category_color, job_type, job_status, project_champion, lead_score'
const STALE_MINUTES = 30

const unwrap = ({ data, error }) => {
  if (error) throw new Error(error.message)
  return data || []
}

// Loads the whole planning window once, so switching days is instant and every
// panel works from the same data.
export function useDispatchData(today) {
  const [reps, setReps] = useState([])
  const [tasks, setTasks] = useState([])
  const [sync, setSync] = useState({ last: null, failing: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const request = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++request.current
    try {
      const [repRows, taskRows, logRows] = await Promise.all([
        supabase.from('dispatch_crews').select('*').order('name').then(unwrap),
        supabase.from('dispatch_tasks').select(TASK_COLUMNS)
          .lte('scheduled_date', addDays(today, WINDOW_DAYS - 1)).gte('end_date', today)
          .order('scheduled_date').order('start_time').then(unwrap),
        supabase.from('dispatch_sync_log').select('status, error, finished_at')
          .in('status', ['ok', 'error']).not('finished_at', 'is', null)
          .order('finished_at', { ascending: false }).limit(20).then(unwrap),
      ])
      if (mine !== request.current) return null // a newer load is already on its way
      const last = logRows.find(l => l.status === 'ok')?.finished_at || null
      setReps(repRows)
      setTasks(taskRows)
      setSync({ last, failing: logRows[0]?.status === 'error' ? logRows[0].error : null })
      setError(null)
      return { last }
    } catch (e) {
      if (mine === request.current) setError(e.message)
      return null
    } finally {
      if (mine === request.current) setLoading(false)
    }
  }, [today])

  // First load. If the calendar is stale, catch up right away.
  useEffect(() => {
    let cancelled = false
    reload().then(async (r) => {
      if (cancelled || !r) return
      if (r.last && Date.now() - Date.parse(r.last) < STALE_MINUTES * 60000) return
      try { await triggerSync() } catch { /* logged by the server; the reload below shows it */ }
      if (!cancelled) await reload()
    })
    return () => { cancelled = true }
  }, [reload])

  // One reload per burst of changes: a sync can touch dozens of rows at once.
  useEffect(() => {
    let timer = null
    const soon = () => { clearTimeout(timer); timer = setTimeout(reload, 1200) }
    const channel = supabase.channel('dispatch-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dispatch_tasks' }, soon)
      .subscribe()
    const poll = setInterval(reload, 5 * 60000)
    const onVisible = () => { if (document.visibilityState === 'visible') soon() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer); clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
    }
  }, [reload])

  return { reps, tasks, sync, loading, error, reload }
}

async function post(path, body) {
  const r = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error || `Server error ${r.status}`)
  return data
}

export const triggerSync = () => post('/api/sync-jobtread')
export const updateReps = (updates) => post('/api/update-reps', { updates })
export const suggestSlots = (search) => post('/api/suggest-slots', search)
