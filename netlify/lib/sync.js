// Copies the next 14 days of the JobTread calendar into dispatch_tasks.
// Read-only toward JobTread: this app must never write to it.

import { addDays, todayISO, toMinutes, WINDOW_DAYS } from '../../shared/dates.js'
import { classifyTask } from '../../shared/classify.js'
import { attribute, buildRepIndex, normalizeName } from '../../shared/reps.js'
import { MARKETS, marketOf } from '../../shared/markets.js'

const JT_URL = 'https://api.jobtread.com/pave'
const PAGE_SIZE = 50   // JobTread rejects bigger pages of this query (413)
const MAX_PAGES = 40

const FIELDS = {
  SALES_REP: '22Nx8AjZSNmw',
  JOB_TYPE: '22Nx8AmPrjTd',
  JOB_STATUS: '22NzE5gAPktJ',
  PROJECT_CHAMPION: '22Nx8AjgzaWT',
  LEAD_SCORE: '22NzWRqaNkMB',
}
const NOT_A_PERSON = new Set(['house account'])
const NEW_REP_COLORS = ['#c27ba0', '#6fa8a0', '#c9a227', '#7f8fd1', '#b8735a', '#5fa3c7']

function tasksQuery({ grantKey, orgId, start, end, page }) {
  return {
    query: {
      $: { grantKey },
      organization: {
        $: { id: orgId },
        tasks: {
          $: {
            size: PAGE_SIZE,
            ...(page ? { page } : {}),
            // Overlap test, not "starts in the window": a three-day "DAY OFF" that
            // began yesterday still has the rep out today.
            where: { and: [['isToDo', false], ['startDate', '<=', end], ['endDate', '>=', start]] },
          },
          nextPage: {},
          nodes: {
            id: {}, name: {}, startDate: {}, startTime: {}, endDate: {}, endTime: {}, completed: {},
            taskType: { id: {}, name: {}, color: {} },
            assignedMemberships: { $: { size: 6 }, nodes: { user: { id: {}, name: {} } } },
            job: {
              id: {}, name: {},
              location: { id: {}, address: {}, latitude: {}, longitude: {} },
              customFieldValues: {
                $: {
                  size: 10,
                  where: { in: [{ field: ['customField', 'id'] }, Object.values(FIELDS).map(value => ({ value }))] },
                },
                nodes: { value: {}, customField: { id: {} } },
              },
            },
          },
        },
      },
    },
  }
}

export async function pullTasks({ grantKey, orgId, start, end, fetchImpl = fetch }) {
  const nodes = []
  let page = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const resp = await fetchImpl(JT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tasksQuery({ grantKey, orgId, start, end, page })),
    })
    if (!resp.ok) throw new Error(`JobTread returned ${resp.status}: ${(await resp.text()).slice(0, 200)}`)
    const tasks = (await resp.json())?.organization?.tasks
    if (!Array.isArray(tasks?.nodes)) throw new Error('JobTread sent an unexpected response')
    nodes.push(...tasks.nodes)
    if (!tasks.nextPage) return nodes
    page = tasks.nextPage
  }
  throw new Error(`JobTread returned more than ${MAX_PAGES * PAGE_SIZE} entries`)
}

function hoursOf(t, kind) {
  const start = toMinutes(t.startTime)
  const end = toMinutes(t.endTime)
  if (start != null && end != null && end > start) return (end - start) / 60
  return kind === 'visit' || kind === 'call' ? 1 : 8
}

const hhmm = (time) => (time ? String(time).slice(0, 5) : null)
const coord = (n) => (typeof n === 'number' && Number.isFinite(n) && n !== 0 ? n : null)

export function toRow(t, repIndex) {
  const field = new Map((t.job?.customFieldValues?.nodes || []).map(v => [v?.customField?.id, v?.value ?? null]))
  const endDate = t.endDate && t.endDate > t.startDate ? t.endDate : t.startDate
  const kind = classifyTask({
    name: t.name, typeName: t.taskType?.name, hasJob: Boolean(t.job),
    startDate: t.startDate, endDate, startTime: t.startTime,
  })
  const salesRep = field.get(FIELDS.SALES_REP) || null
  const { crew_id, co_crew_ids } = attribute({
    kind, salesRep, assignees: (t.assignedMemberships?.nodes || []).map(n => n.user),
  }, repIndex)

  return {
    id: `jt-${t.id}`,
    jt_task_id: t.id,
    jt_job_id: t.job?.id || null,
    job_name: t.job?.name || t.name || 'Unnamed',
    job_address: t.job?.location?.address || null,
    lat: coord(t.job?.location?.latitude),
    lng: coord(t.job?.location?.longitude),
    scheduled_date: t.startDate,
    end_date: endDate,
    start_time: hhmm(t.startTime),
    duration_hrs: hoursOf(t, kind),
    crew_id,
    co_crew_ids,
    kind,
    is_blocker: kind === 'hold',
    is_non_dispatch: kind === 'crew' || kind === 'call',
    status: t.completed === 1 || t.completed === true ? 'completed' : 'scheduled',
    task_description: t.name || null,
    task_category: t.taskType?.name || 'Uncategorized',
    task_category_color: t.taskType?.color || null,
    job_type: field.get(FIELDS.JOB_TYPE) || null,
    job_status: field.get(FIELDS.JOB_STATUS) || null,
    project_champion: field.get(FIELDS.PROJECT_CHAMPION) || null,
    lead_score: field.get(FIELDS.LEAD_SCORE) || null,
  }
}

// A Sales Rep who runs a visit but isn't in the app gets added, so a new hire's
// appointments don't sit under "Unassigned" until somebody notices.
export function findNewReps(nodes, reps) {
  const known = new Set(reps.map(r => normalizeName(r.name)))
  const found = new Map()
  for (const t of nodes) {
    const name = (t.job?.customFieldValues?.nodes || []).find(v => v?.customField?.id === FIELDS.SALES_REP)?.value
    const key = normalizeName(name)
    if (!key || known.has(key) || found.has(key) || NOT_A_PERSON.has(key)) continue
    const kind = classifyTask({
      name: t.name, typeName: t.taskType?.name, hasJob: true,
      startDate: t.startDate, endDate: t.endDate, startTime: t.startTime,
    })
    if (kind !== 'visit') continue
    const user = (t.assignedMemberships?.nodes || []).map(n => n.user).find(u => normalizeName(u?.name) === key)
    const market = marketOf(coord(t.job?.location?.latitude), coord(t.job?.location?.longitude))
    found.set(key, {
      id: `rep-${key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      name: String(name).trim(),
      jt_user_id: user?.id || null,
      market: MARKETS[market || 'chicago'].label,
      color: NEW_REP_COLORS[(reps.length + found.size) % NEW_REP_COLORS.length],
      active: true,
      priority_tier: 2,
    })
  }
  return [...found.values()]
}

const COMPARE = ['jt_job_id', 'job_name', 'job_address', 'lat', 'lng', 'scheduled_date', 'end_date', 'start_time',
  'duration_hrs', 'crew_id', 'co_crew_ids', 'kind', 'is_blocker', 'is_non_dispatch', 'status', 'task_description',
  'task_category', 'task_category_color', 'job_type', 'job_status', 'project_champion', 'lead_score']

const same = (a, b) => COMPARE.every(k =>
  k === 'duration_hrs' ? Number(a[k]) === Number(b[k]) : JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null))

export async function runSync({ sb, grantKey, orgId, now = new Date(), fetchImpl = fetch }) {
  const must = ({ data, error }, what) => {
    if (error) throw new Error(`${what}: ${error.message}`)
    return data
  }
  const log = must(await sb.from('dispatch_sync_log').insert({ status: 'running' }).select('id').single(), 'Sync log')
  const finish = (status, rows, error = null) => sb.from('dispatch_sync_log')
    .update({ finished_at: new Date().toISOString(), rows_touched: rows, status, error }).eq('id', log.id)

  try {
    const start = todayISO(now)
    const end = addDays(start, WINDOW_DAYS - 1)
    const nodes = (await pullTasks({ grantKey, orgId, start, end, fetchImpl })).filter(t => t.startDate)

    let reps = must(await sb.from('dispatch_crews').select('id, name, jt_user_id, active'), 'Load reps') || []
    const added = findNewReps(nodes, reps)
    if (added.length) {
      must(await sb.from('dispatch_crews').upsert(added, { onConflict: 'id', ignoreDuplicates: true }), 'Add reps')
      reps = [...reps, ...added]
    }

    const index = buildRepIndex(reps)
    const rows = nodes.map(t => toRow(t, index))
    const existing = must(await sb.from('dispatch_tasks').select(['id', ...COMPARE].join(','))
      .lte('scheduled_date', end).or(`end_date.gte.${start},scheduled_date.gte.${start}`), 'Load current calendar') || []
    const current = new Map(existing.map(r => [r.id, r]))

    // Write only what changed, so open screens aren't told about 150 non-events.
    const stamp = new Date().toISOString()
    const changed = rows.filter(r => !current.has(r.id) || !same(r, current.get(r.id)))
      .map(r => ({ ...r, last_synced_at: stamp, updated_at: stamp }))
    for (let i = 0; i < changed.length; i += 200) {
      must(await sb.from('dispatch_tasks').upsert(changed.slice(i, i + 200), { onConflict: 'id' }), 'Save calendar')
    }

    // Entries deleted or moved out of the window in JobTread have to go, or reps
    // look busy with appointments that no longer exist. An empty pull is more
    // likely a JobTread hiccup than an empty calendar, so it never clears anything.
    const seen = new Set(rows.map(r => r.id))
    const gone = rows.length ? existing.filter(r => !seen.has(r.id)).map(r => r.id) : []
    for (let i = 0; i < gone.length; i += 100) {
      must(await sb.from('dispatch_tasks').delete().in('id', gone.slice(i, i + 100)), 'Remove old entries')
    }

    must(await finish('ok', rows.length), 'Sync log')
    return {
      ok: true, pulled: rows.length, changed: changed.length, removed: gone.length,
      new_reps: added.map(r => r.name),
      kinds: rows.reduce((acc, r) => ({ ...acc, [r.kind]: (acc[r.kind] || 0) + 1 }), {}),
    }
  } catch (err) {
    await finish('error', 0, String(err.message).slice(0, 500))
    throw err
  }
}
