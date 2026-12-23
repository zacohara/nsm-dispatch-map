import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, todayISO, dayBucket, toMinutes, isWeekend, holidayName } from '../shared/dates.js'
import { classifyTask, timeInTitle } from '../shared/classify.js'
import { attribute, buildRepIndex } from '../shared/reps.js'
import { marketOf } from '../shared/markets.js'
import { estimateDrive } from '../shared/geo.js'
import { findOpenings, openingsFor } from '../shared/fit.js'
import { findAlerts } from '../shared/alerts.js'
import { runSync, toRow, findNewReps } from '../netlify/lib/sync.js'

const kind = (name, typeName, o = {}) => classifyTask({
  name, typeName, hasJob: o.hasJob ?? true, startDate: '2026-12-28', endDate: o.end || '2026-12-28', startTime: o.at ?? '09:00',
})
const TODAY = '2026-12-28' // a Monday
const luke = { id: 'luke', name: 'Luke', market: 'Chicago', home_lat: 42.0953, home_lng: -87.9376, priority_tier: 2 }
const ryan = { id: 'ryan', name: 'Ryan', market: 'Milwaukee', home_lat: 43.0389, home_lng: -87.9065, priority_tier: 2 }
const visit = (id, start_time, o = {}) => ({
  id, kind: 'visit', crew_id: 'luke', co_crew_ids: [], scheduled_date: TODAY, end_date: TODAY, start_time,
  duration_hrs: 1, lat: 42.05, lng: -87.85, job_name: id, status: 'scheduled', ...o,
})
const hold = (start_time, duration_hrs, o = {}) => visit('off', start_time, { kind: 'hold', duration_hrs, lat: null, lng: null, task_description: 'NO SITE VISITS', ...o })
const lead = { lat: 42.03, lng: -87.80 }
const search = (tasks, o = {}) => ({ rep: luke, day: TODAY, today: TODAY, nowMinutes: 0, tasks, lead, minutes: 60, drive: estimateDrive, ...o })

test('today is Chicago time, not server time', () => {
  assert.equal(todayISO(new Date('2026-12-24T03:00:00Z')), '2026-12-23')
  assert.equal(todayISO(new Date('2026-12-24T07:00:00Z')), '2026-12-24')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2027-03-13', 1), '2027-03-14')
  assert.equal(isWeekend('2026-12-26'), true)
  assert.equal(dayBucket('2026-12-31', TODAY), 'next3')
  assert.equal(dayBucket('2027-01-01', TODAY), 'later')
  assert.equal(toMinutes('08:30:00.000'), 510)
})

test('real calendar entries land in the right group', () => {
  assert.equal(kind('Estimate appointment 9am - Lee Morris, 1232 W 103rd St', '2 Estimate/Bid Requests'), 'visit')
  assert.equal(kind('Carlos- Estimate', '2 Estimate/Bid Requests'), 'visit')
  assert.equal(kind('Ship', '2 Estimate/Bid Requests', { at: '' }), 'call')
  assert.equal(kind('close', '3 Close The Deal!'), 'call')
  assert.equal(kind('Niels DeVita Site Visit', '3 Close The Deal!'), 'visit')
  assert.equal(kind('Elite-Guardia job start', '4 Production Residential', { end: '2026-12-30' }), 'crew')
  assert.equal(kind('Pre-job Walkthrough and Keys hand-off', '5 Production Commercial'), 'visit')
  for (const off of ['NO SITE VISITS', 'OFF ON FRIDAYS', 'Off for Networking Per Les', 'WFH Day! No Estimates', 'Estimates DAY OFF', 'Lunch Mark', 'No Estimates in Afternoon']) {
    assert.equal(kind(off, '1 Urgent Must Do', { hasJob: false }), 'hold', off)
  }
  assert.equal(timeInTitle('Estimate appointment 10:30am - X, 5101 N Hamlin Ave'), 630)
  assert.equal(timeInTitle('Carlos- Estimate'), null)
})

test('the assigned person beats the job sales rep, and holds stay personal', () => {
  const index = buildRepIndex([{ id: 'luke', name: 'Luke Bergman', jt_user_id: 'u1' }, { id: 'roman', name: 'Roman', jt_user_id: 'u2' }])
  const both = [{ id: 'u2', name: 'Roman Kamilevskyi' }, { id: 'u1', name: 'Luke Bergman' }]
  assert.deepEqual(attribute({ kind: 'visit', salesRep: 'Luke Bergman', assignees: both }, index), { crew_id: 'luke', co_crew_ids: ['roman'] })
  assert.equal(attribute({ kind: 'visit', salesRep: 'Luke Bergman', assignees: [{ id: 'u2' }] }, index).crew_id, 'roman')
  assert.equal(attribute({ kind: 'visit', salesRep: 'Luke Bergman', assignees: [] }, index).crew_id, 'luke')
  assert.equal(attribute({ kind: 'hold', salesRep: 'Luke Bergman', assignees: [] }, index).crew_id, null)
})

test('openings respect appointments, drive time and time off', () => {
  const tasks = [visit('a', '09:00'), visit('b', '13:00')]
  const found = openingsFor(search(tasks))
  assert.ok(found.length > 0)
  for (const o of found) {
    assert.ok(o.end_min <= 9 * 60 || (o.start_min >= 10 * 60 && o.end_min <= 13 * 60) || o.start_min >= 14 * 60, JSON.stringify(o))
    assert.ok(o.start_min >= 480 && o.end_min <= 1020)
  }
  assert.equal(openingsFor(search([hold('09:00', 8)])).length, 0, 'full day off')
  assert.equal(openingsFor(search([hold(null, 8)])).length, 0, 'untimed day off')
  assert.equal(openingsFor(search([hold('09:00', 8, { scheduled_date: '2026-12-26' })])).length, 0, 'day off that started earlier')
  for (const o of openingsFor(search([hold('13:00', 4)]))) assert.ok(o.end_min <= 13 * 60)
  assert.equal(openingsFor(search([visit('a', '08:00', { duration_hrs: 9 })])).length, 0, 'solid day')
  const joined = visit('c', '08:00', { duration_hrs: 9, crew_id: 'someone', co_crew_ids: ['luke'] })
  assert.equal(openingsFor(search([joined])).length, 0, 'second person on a visit is busy too')
  assert.equal(openingsFor(search([visit('x', '08:00', { duration_hrs: 9, kind: 'call' })])).length, 1, 'desk work does not block')
})

test('nothing is offered in the past', () => {
  for (const o of openingsFor(search([], { nowMinutes: 13 * 60 }))) assert.ok(o.start_min >= 14 * 60)
  assert.equal(openingsFor(search([], { nowMinutes: 16 * 60 })).length, 0)
})

test('holidays and blocked mornings are left alone', () => {
  assert.equal(holidayName('2026-12-25'), 'Christmas')
  assert.equal(holidayName('2027-01-01'), "New Year's Day")
  assert.equal(holidayName('2026-11-26'), 'Thanksgiving')
  assert.equal(holidayName('2027-09-06'), 'Labor Day')
  assert.equal(holidayName('2026-12-28'), null)
  assert.equal(openingsFor(search([], { day: '2027-01-01' })).length, 0)
  assert.equal(openingsFor(search([]))[0].start_min, 9 * 60, 'empty day starts at 9')
  assert.ok(openingsFor(search([hold('09:00', 3)])).every(o => o.start_min >= 12 * 60))
})

test('an open day far away never beats a rep who is nearby', () => {
  const milwaukee = { lat: 43.05, lng: -87.95 }
  const r = findOpenings({ reps: [luke, ryan], tasks: [], lead: milwaukee, minutes: 60, today: TODAY, nowMinutes: 0, windowDays: 14, drive: estimateDrive })
  assert.equal(r[0].rep_id, 'ryan')
  assert.deepEqual([...new Set(r.map(o => o.bucket))].sort(), ['later', 'next3', 'today'])
  const dallas = findOpenings({ reps: [luke, ryan], tasks: [], lead: { lat: 32.78, lng: -96.8 }, minutes: 60, today: TODAY, nowMinutes: 0, windowDays: 14, drive: estimateDrive })
  assert.equal(dallas.length, 0)
})

test('alerts catch the mistakes that cost appointments', () => {
  const types = (tasks) => findAlerts({ tasks, reps: [luke], today: TODAY }).map(a => a.type)
  assert.deepEqual(types([visit('ok', '09:00', { task_description: 'Estimate appointment 9am - A' })]), [])
  assert.deepEqual(types([visit('m', '14:00', { task_description: 'Estimate appointment 3pm - Tom' })]), ['time-mismatch'])
  assert.deepEqual(types([visit('u', '09:00', { crew_id: null })]), ['unassigned'])
  assert.deepEqual(types([visit('a', '09:00'), visit('b', '09:30')]), ['overlap'])
  assert.deepEqual(types([visit('a', '09:00'), hold('09:00', 8)]), ['day-off'])
  assert.deepEqual(types([hold('13:00', 4), visit('a', '14:00'), visit('b', '16:00')]), ['blocked-time', 'blocked-time'])
  assert.deepEqual(types([visit('a', '09:00'), visit('b', '10:00', { lat: 43.05, lng: -87.95 })]), ['tight-drive'])
})

test('markets cover every city North Shore works in', () => {
  assert.equal(marketOf(41.7446, -88.1593), 'chicago')
  assert.equal(marketOf(43.04, -88.10), 'milwaukee')
  assert.equal(marketOf(39.77, -86.15), 'indianapolis')
  assert.equal(marketOf(41.07, -85.14), 'fortwayne')
  assert.equal(marketOf(32.8, -96.8), 'dallas')
})

// Just enough of the Supabase client to run a sync in memory.
function fakeDb(tables) {
  const calls = { upserts: 0, deletes: 0 }
  const from = (name) => {
    let op = null
    const q = {
      insert: (r) => { op = ['insert', r]; return q },
      update: (r) => { op = ['update', r]; return q },
      upsert: (rows, o) => {
        calls.upserts += rows.length
        for (const r of rows) {
          const i = tables[name].findIndex(x => x.id === r.id)
          if (i < 0) tables[name].push(r)
          else if (!o?.ignoreDuplicates) tables[name][i] = { ...tables[name][i], ...r }
        }
        return Promise.resolve({ error: null })
      },
      delete: () => { op = ['delete']; return q },
      in: (_, ids) => { calls.deletes += ids.length; tables[name] = tables[name].filter(r => !ids.includes(r.id)); return Promise.resolve({ error: null }) },
      select: () => q, lte: () => q, or: () => q,
      single: () => Promise.resolve({ data: { id: 'log' }, error: null }),
      eq: (_, id) => { Object.assign(tables.dispatch_sync_log[0] ||= { id }, op[1]); return Promise.resolve({ error: null }) },
      then: (ok, no) => Promise.resolve({ data: structuredClone(tables[name]), error: null }).then(ok, no),
    }
    return q
  }
  return { from, calls }
}
const jt = (id, o = {}) => ({
  id, name: 'Estimate appointment 9am - A', startDate: '2026-12-28', endDate: '2026-12-28', startTime: '09:00:00.000', endTime: '10:00:00.000', completed: 0,
  taskType: { name: '2 Estimate/Bid Requests', color: '#2de139' }, assignedMemberships: { nodes: [{ user: { id: 'u9', name: 'New Person' } }] },
  job: { id: 'j', name: 'Job', location: { address: 'x', latitude: 42, longitude: -87.8 }, customFieldValues: { nodes: [{ customField: { id: '22Nx8AjZSNmw' }, value: 'New Person' }] } }, ...o,
})
const reply = (nodes) => async () => new Response(JSON.stringify({ organization: { tasks: { nodes, nextPage: null } } }))

test('sync adds new reps, skips no-op writes, and clears cancelled appointments', async () => {
  const tables = { dispatch_crews: [], dispatch_tasks: [], dispatch_sync_log: [] }
  const sb = fakeDb(tables)
  const run = (nodes) => runSync({ sb, grantKey: 'k', orgId: 'o', now: new Date('2026-12-28T15:00:00Z'), fetchImpl: reply(nodes) })

  const first = await run([jt('1'), jt('2')])
  assert.deepEqual(first.new_reps, ['New Person'])
  assert.equal(first.changed, 2)
  assert.equal(tables.dispatch_tasks[0].crew_id, 'rep-new-person')

  assert.equal((await run([jt('1'), jt('2')])).changed, 0, 'unchanged calendar writes nothing')

  const third = await run([jt('1', { startTime: '11:00:00.000', endTime: '12:00:00.000' })])
  assert.equal(third.changed, 1)
  assert.equal(third.removed, 1)
  assert.deepEqual(tables.dispatch_tasks.map(t => t.id), ['jt-1'])

  await run([])
  assert.equal(tables.dispatch_tasks.length, 1, 'an empty response never wipes the calendar')
})

test('a failed pull reports the error and leaves the calendar alone', async () => {
  const tables = { dispatch_crews: [], dispatch_tasks: [{ id: 'jt-1' }], dispatch_sync_log: [] }
  await assert.rejects(runSync({ sb: fakeDb(tables), grantKey: 'k', orgId: 'o', fetchImpl: async () => new Response('nope', { status: 401 }) }), /401/)
  assert.equal(tables.dispatch_tasks.length, 1)
  assert.equal(tables.dispatch_sync_log[0].status, 'error')
})

test('visits with no end time are an hour, not eight', () => {
  const row = toRow(jt('1', { endTime: null }), buildRepIndex([]))
  assert.equal(row.duration_hrs, 1)
  assert.equal(findNewReps([jt('1', { name: 'close', taskType: { name: '3 Close The Deal!' } })], []).length, 0)
})

test('real drive times are used when Mapbox answers, estimates when it does not', async () => {
  const { buildDrive } = await import('../shared/drive.js')
  const real = globalThis.fetch
  const a = { lat: 42.1, lng: -87.7 }
  const b = { lat: 42.0, lng: -87.9 }
  try {
    globalThis.fetch = async () => Response.json({ code: 'Ok', durations: [[0, 600], [600, 0]], distances: [[0, 16093.44], [16093.44, 0]] })
    assert.deepEqual((await buildDrive(a, [[b]], 'key'))(b, a), { miles: 10, minutes: 10, live: true })
    globalThis.fetch = async () => new Response('', { status: 403 })
    assert.equal((await buildDrive(a, [[b]], 'key'))(b, a).live, false)
  } finally { globalThis.fetch = real }
})
