# North Shore Dispatch

Shows where every rep is over the next 14 days, flags appointments that will go wrong, and finds the best opening for a new lead. Live at nsm-dispatch.netlify.app.

**JobTread is the source of truth and this app only reads from it.** Bookings and changes are made in JobTread.

## How it works

| Piece | Where |
|---|---|
| Calendar copy, every 15 minutes | `netlify/functions/sync-scheduled.js` |
| Refresh button (same sync, on demand) | `netlify/functions/sync-jobtread.js` |
| Best openings for a lead | `netlify/functions/suggest-slots.js`, logic in `shared/fit.js` |
| Rep on/off, home town, priority | `netlify/functions/update-reps.js` |
| "To check" list | `shared/alerts.js` |
| Sorting entries into visit / hold / call / crew | `shared/classify.js` |

Everything in `shared/` is used by both the browser and the server, so dates, markets and rules can't drift apart.

### What counts as what

- **Visit:** a rep drives there. Goes on the map and the rep's route, and takes up their time.
- **Hold:** rep is unavailable ("NO SITE VISITS", "OFF ON FRIDAYS", any entry with no job attached). Takes up their time.
- **Follow-up:** desk work such as "Close - Smith". Off the map by default, takes no time.
- **Crew job:** production work. Off the map by default, takes no rep time.

New sales reps are added on their own the first time they have a visit in JobTread.

## Develop

```bash
npm install --legacy-peer-deps
cp .env.example .env
npm run dev
npm test
```

Pushing to `main` deploys to Netlify. Run new files in `supabase/migrations/` first.
