import { serviceClient } from '../lib/http.js'
import { runSync } from '../lib/sync.js'

export default async () => {
  const result = await runSync({
    sb: serviceClient(), grantKey: process.env.JT_API_KEY, orgId: process.env.JT_ORG_ID,
  })
  console.log('scheduled sync', JSON.stringify(result))
}

export const config = { schedule: '*/15 * * * *' }
