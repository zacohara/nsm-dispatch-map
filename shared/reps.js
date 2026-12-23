export function normalizeName(s) {
  return String(s || '').toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, ' ').trim()
}

export function buildRepIndex(reps) {
  const byUserId = new Map()
  const byName = new Map()
  for (const r of reps || []) {
    if (r.jt_user_id) byUserId.set(r.jt_user_id, r.id)
    byName.set(normalizeName(r.name), r.id)
  }
  return { byUserId, byName }
}

// Who is this entry for? The people assigned to it in JobTread are who actually
// goes, so they win. The job's Sales Rep breaks a tie between several assigned
// reps, and is the fallback when nobody we know is assigned. Holds never fall
// back to it: a day off belongs to the person who took it.
export function attribute({ kind, salesRep, assignees }, index) {
  const assigned = []
  for (const u of assignees || []) {
    const id = index.byUserId.get(u?.id) || index.byName.get(normalizeName(u?.name))
    if (id && !assigned.includes(id)) assigned.push(id)
  }
  const owner = index.byName.get(normalizeName(salesRep)) || null
  if (kind === 'crew') return { crew_id: owner, co_crew_ids: [] }

  const lead = owner && assigned.includes(owner) ? owner : assigned[0]
  if (lead) return { crew_id: lead, co_crew_ids: assigned.filter(id => id !== lead) }
  return { crew_id: kind === 'hold' ? null : owner, co_crew_ids: [] }
}

export function isOnTask(task, repId) {
  return task.crew_id === repId || (task.co_crew_ids || []).includes(repId)
}
