// POST /api/sync-jobtread: the "Refresh" button, and the app's own catch-up when
// it opens on stale data. The regular refresh is sync-scheduled.js; Netlify does
// not allow a scheduled function to be called by URL, hence two functions.
import { json, serviceClient } from '../lib/http.js'
import { runSync } from '../lib/sync.js'

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const grantKey = process.env.JT_API_KEY
  const orgId = process.env.JT_ORG_ID
  if (!grantKey || !orgId) return json({ error: 'Missing JobTread settings in Netlify' }, 500)
  try {
    const sb = serviceClient()
    // Several people opening the app at once should cost one pull, not several.
    const { data: recent } = await sb.from('dispatch_sync_log').select('id')
      .eq('status', 'ok').gte('finished_at', new Date(Date.now() - 20000).toISOString()).limit(1)
    if (recent?.length) return json({ ok: true, changed: 0, removed: 0, new_reps: [], recent: true })
    return json(await runSync({ sb, grantKey, orgId }))
  } catch (err) {
    console.error('sync failed', err)
    return json({ error: err.message }, 502)
  }
}
