import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, coversDay, todayISO, WINDOW_DAYS } from '../shared/dates.js'
import { MARKETS, marketKeyFromLabel, marketOf } from '../shared/markets.js'
import { isOnTask } from '../shared/reps.js'
import { findAlerts } from '../shared/alerts.js'
import { triggerSync, useDispatchData } from './lib/data'
import { fmtLongDate, timeAgo } from './lib/utils'
import { readView, writeView } from './lib/view'
import AttentionPanel from './components/AttentionPanel'
import Icon from './components/Icon'
import DayStrip from './components/DayStrip'
import IntroSplash from './components/IntroSplash'
import LeadPanel from './components/LeadPanel'
import MapView from './components/MapView'
import MarketTabs from './components/MarketTabs'
import RepList from './components/RepList'
import RepSettings from './components/RepSettings'
import SwapIdeas from './components/SwapIdeas'
import Timeline from './components/Timeline'

const remember = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode */ } }
const recall = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }

// Re-renders every half minute, so "today" rolls over on a tab left open
// overnight and "updated 4 min ago" stays true.
function useClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  return now
}

export default function App() {
  const now = useClock()
  const today = todayISO(new Date(now))
  const [start] = useState(readView)
  const [pickedDate, setPickedDate] = useState(start.day || null)
  const date = /^\d{4}-\d\d-\d\d$/.test(pickedDate || '') && pickedDate >= today && pickedDate < addDays(today, WINDOW_DAYS) ? pickedDate : today

  const { reps: allReps, tasks, sync, loading, error, reload } = useDispatchData(today)
  const [market, setMarket] = useState(() => { const m = start.market || recall('nsm-dispatch-view-market', 'all'); return m === 'all' || MARKETS[m] ? m : 'all' })
  const [layers, setLayers] = useState(() => (start.show ? { calls: start.show.includes('calls'), crew: start.show.includes('crew') } : recall('nsm-dispatch-layers', { calls: false, crew: false })))
  const [repId, setRepId] = useState(start.rep || null)
  const [taskId, setTaskId] = useState(null)
  const [panel, setPanel] = useState(['lead', 'alerts'].includes(start.panel) ? start.panel : null)
  const [lead, setLead] = useState(null)
  const [slot, setSlot] = useState(null)
  const [hoverSlot, setHoverSlot] = useState(null)
  const [showReps, setShowReps] = useState(false)
  const [showTimeline, setShowTimeline] = useState(start.timeline === '1')
  const [drawer, setDrawer] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)

  const flash = useCallback((msg, type = 'info') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), type === 'error' ? 6000 : 3000)
  }, [])

  // ── What's on screen ────────────────────────────────────
  const activeReps = useMemo(() => allReps.filter(r => r.active !== false), [allReps])
  const inactiveReps = useMemo(() => allReps.filter(r => r.active === false), [allReps])
  const repMarket = useCallback((r) => marketOf(r.home_lat, r.home_lng) || marketKeyFromLabel(r.market), [])

  const marketTasks = useMemo(() => {
    if (market === 'all') return tasks
    const home = new Map(allReps.map(r => [r.id, repMarket(r)]))
    return tasks.filter(t => (marketOf(t.lat, t.lng) || home.get(t.crew_id) || market) === market)
  }, [tasks, allReps, market, repMarket])

  const dayTasks = useMemo(() => marketTasks.filter(t => coversDay(t, date)), [marketTasks, date])
  const allDayTasks = useMemo(() => tasks.filter(t => coversDay(t, date)), [tasks, date])
  const reps = useMemo(() => activeReps.filter(r => market === 'all' || repMarket(r) === market
    || dayTasks.some(t => t.kind === 'visit' && isOnTask(t, r.id))), [activeReps, market, dayTasks, repMarket])

  const alerts = useMemo(() => findAlerts({ tasks: marketTasks, reps: activeReps, today }), [marketTasks, activeReps, today])
  const { visitCounts, alertCounts, marketCounts } = useMemo(() => {
    const count = (list, key) => list.reduce((acc, x) => { const k = key(x); if (k) acc[k] = (acc[k] || 0) + 1; return acc }, {})
    return {
      visitCounts: count(marketTasks.filter(t => t.kind === 'visit'), t => t.scheduled_date),
      alertCounts: count(alerts, a => a.day),
      marketCounts: count(tasks.filter(t => t.kind === 'visit'), t => marketOf(t.lat, t.lng)),
    }
  }, [marketTasks, tasks, alerts])
  const kinds = (k) => dayTasks.filter(t => t.kind === k).length

  useEffect(() => writeView({
    day: date === today ? '' : date, market: market === 'all' ? '' : market, rep: repId, panel,
    show: Object.keys(layers).filter(k => layers[k]).join(','), timeline: showTimeline ? '1' : '',
  }), [date, today, market, repId, panel, layers, showTimeline])

  // ── Actions ─────────────────────────────────────────────
  const goTo = (d) => { setPickedDate(d); setTaskId(null) }
  const changeMarket = (m) => { setMarket(m); remember('nsm-dispatch-view-market', m); setRepId(null); setTaskId(null) }
  const toggleLayer = (k) => setLayers(l => { const next = { ...l, [k]: !l[k] }; remember('nsm-dispatch-layers', next); return next })
  const selectRep = (id) => { setRepId(id); setTaskId(null) }

  const closeLead = useCallback(() => { setPanel(null); setLead(null); setSlot(null); setHoverSlot(null) }, [])
  const openLead = useCallback(() => { setPanel('lead'); setDrawer(false); setRepId(null); setTaskId(null) }, [])
  const chooseSlot = (s) => { setSlot(s); setHoverSlot(null); if (s) goTo(s.day) }
  const openAlert = (a) => {
    if (a.task.crew_id) setRepId(a.task.crew_id)
    setPickedDate(a.day)
    setTaskId(a.task.id)
    if (window.innerWidth < 1024) setPanel(null)
  }

  const refresh = async () => {
    setSyncing(true)
    try {
      const r = await triggerSync()
      await reload()
      const moved = (r.changed || 0) + (r.removed || 0)
      const added = r.new_reps?.length ? ` Added ${r.new_reps.join(', ')}.` : ''
      flash((moved ? `${moved} change${moved === 1 ? '' : 's'} from JobTread.` : 'Already up to date.') + added, 'success')
    } catch (e) {
      flash(`Couldn't refresh: ${e.message}`, 'error')
    } finally {
      setSyncing(false)
    }
  }

  // "/" opens the lead search. Esc backs out one step at a time.
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)
      if (e.key === '/' && !typing && !showReps) { e.preventDefault(); openLead() }
      if (e.key !== 'Escape' || showReps) return
      if (slot) setSlot(null)
      else if (panel === 'lead') closeLead()
      else if (panel) setPanel(null)
      else if (taskId) setTaskId(null)
      else setRepId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slot, panel, taskId, showReps, openLead, closeLead])

  const ageMin = sync.last ? (now - Date.parse(sync.last)) / 60000 : Infinity
  const behind = !loading && (ageMin > 45 || sync.failing)

  return (
    <div className="h-[100dvh] flex flex-col bg-mortar-950 overflow-hidden">
      <IntroSplash />

      <header className="brick-texture border-b border-mortar-800 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={() => setDrawer(true)} className="icon-btn md:hidden" aria-label="Show reps"><Icon name="menu" /></button>
        <img src="/ns-mark.png" alt="" className="w-9 h-9 object-contain" />
        <h1 className="font-display text-cream text-xl whitespace-nowrap hidden sm:block"><span className="hidden lg:inline">North Shore </span><span className="text-ns-400">Dispatch</span></h1>
        <button type="button" onClick={openLead} className={`${panel === 'lead' ? 'btn' : 'btn-primary !px-3'} flex items-center gap-1.5`} title="Shortcut: /">
          <Icon name="plus" size={16} />Book a lead
        </button>
        <div className="flex-1" />
        <button type="button" onClick={() => setPanel(p => (p === 'alerts' ? null : 'alerts'))} disabled={loading} aria-pressed={panel === 'alerts'}
          className={`btn ${alerts.length ? '!text-amber-300' : ''}`}>
          {loading ? 'To check' : `${alerts.length} to check`}
        </button>
        <div className="hidden md:block"><MarketTabs market={market} onChange={changeMarket} counts={marketCounts} /></div>
        <button type="button" onClick={() => setShowReps(true)} className="btn hidden sm:block">Reps</button>
        <span className="hidden xl:block text-xs text-mortar-500 whitespace-nowrap min-w-[112px] text-right">{loading ? '' : `Updated ${timeAgo(sync.last, now)}`}</span>
        <button type="button" onClick={refresh} disabled={syncing} className={`btn hidden md:block ${behind ? '!text-amber-300' : ''}`}
          title={`${sync.failing ? `Last try failed: ${sync.failing}. ` : ''}Updated from JobTread ${timeAgo(sync.last, now)}`}>
          {syncing ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>
      <div className="md:hidden px-3 py-1.5 bg-mortar-900 border-b border-mortar-800 flex gap-2 overflow-x-auto">
        <MarketTabs market={market} onChange={changeMarket} counts={marketCounts} />
        <button type="button" onClick={() => setShowReps(true)} className="btn sm:hidden">Reps</button>
        <button type="button" onClick={refresh} disabled={syncing} className={`btn ml-auto ${behind ? '!text-amber-300' : ''}`}>{syncing ? 'Refreshing…' : 'Refresh'}</button>
      </div>

      {(error || behind) && (
        <div role="alert" className="px-3 py-1.5 text-xs bg-amber-500/15 text-amber-200 border-b border-amber-500/40">
          {error ? `Couldn't load the calendar: ${error}` : `This calendar may be out of date. Last update from JobTread: ${timeAgo(sync.last, now)}.`}
          {sync.failing && !error && ` JobTread said: ${sync.failing}`}
        </div>
      )}

      <DayStrip today={today} date={date} onChange={goTo} loading={loading} visitCounts={visitCounts} alertCounts={alertCounts} />

      <div className="flex-1 flex min-h-0 relative">
        {drawer && <div className="md:hidden fixed inset-0 bg-black/60 z-[1900]" onClick={() => setDrawer(false)} />}
        <aside aria-label="Reps" className={`fixed md:static inset-y-0 left-0 z-[2000] md:z-auto w-[300px] flex-shrink-0 flex flex-col border-r border-mortar-800 bg-mortar-950 transition-transform md:translate-x-0 ${drawer ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="px-3 py-2 border-b border-mortar-800 flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-cream">{fmtLongDate(date)}</div>
              <div className="text-xs text-mortar-300">{loading ? '\u00a0' : `${kinds('visit')} visit${kinds('visit') === 1 ? '' : 's'}`}</div>
            </div>
            <button type="button" onClick={() => setDrawer(false)} className="icon-btn md:hidden" aria-label="Close"><Icon name="close" /></button>
          </div>
          <div className="flex-1 min-h-0">
            <RepList loading={loading}
              reps={reps} inactiveReps={inactiveReps} dayTasks={dayTasks} day={date} alerts={alerts}
              selectedRepId={repId} onSelectRep={selectRep}
              selectedTaskId={taskId} onSelectTask={(id) => { setTaskId(id); setDrawer(false) }}
              footer={<SwapIdeas reps={activeReps} dayTasks={allDayTasks} day={date} />}
            />
          </div>
        </aside>

        <main className="flex-1 relative min-w-0">
          <MapView
            reps={reps} allReps={allReps} dayTasks={dayTasks} day={date} market={market} layers={layers}
            selectedRepId={repId} selectedTaskId={taskId} onSelectTask={setTaskId}
            lead={lead} slots={lead?.suggestions} slot={hoverSlot || slot}
          />
          <div className="absolute bottom-6 left-3 z-[500] flex flex-wrap gap-1.5">
            {[['calls', 'call', 'Follow-ups'], ['crew', 'crew', 'Crew jobs']].map(([key, kind, label]) => kinds(kind) > 0 && (
              <button key={key} type="button" aria-pressed={layers[key]} onClick={() => toggleLayer(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shadow-lg ${layers[key] ? 'bg-mortar-700 text-cream' : 'bg-mortar-900/95 text-mortar-300 hover:bg-mortar-800'}`}>
                {layers[key] ? 'Hide' : 'Show'} {label.toLowerCase()} ({kinds(kind)})
              </button>
            ))}
          </div>
        </main>

        {panel && (
          <aside className="absolute lg:static inset-x-0 bottom-0 h-[78%] sm:inset-x-auto sm:right-0 sm:inset-y-0 sm:h-auto z-[1500] lg:z-auto sm:w-[360px] flex-shrink-0 border-t sm:border-t-0 sm:border-l border-mortar-700 bg-mortar-900 shadow-2xl lg:shadow-none">
            {panel === 'lead'
              ? <LeadPanel reps={activeReps} tasks={tasks} result={lead} onResult={setLead} selected={slot} onSelect={chooseSlot} onHover={setHoverSlot} onClose={closeLead} onFlash={flash} />
              : <AttentionPanel alerts={alerts} reps={allReps} onOpen={openAlert} onClose={() => setPanel(null)} />}
          </aside>
        )}
      </div>

      <div className="hidden sm:block">
        <button type="button" aria-expanded={showTimeline} onClick={() => setShowTimeline(v => !v)}
          className="w-full px-3 py-1.5 border-t border-mortar-800 bg-mortar-900 text-xs font-semibold text-mortar-300 hover:text-cream text-left flex items-center gap-1.5">
          <Icon name="chevron" size={14} className={`transition-transform ${showTimeline ? 'rotate-90' : ''}`} />{showTimeline ? 'Hide timeline' : 'Show timeline'}
        </button>
        {showTimeline && (
          <Timeline reps={reps} dayTasks={dayTasks} day={date} selectedRepId={repId} onSelectRep={selectRep} onSelectTask={setTaskId} slots={lead?.suggestions || []} />
        )}
      </div>

      {showReps && <RepSettings reps={allReps} onClose={() => setShowReps(false)} onSaved={reload} onFlash={flash} />}
      {toast && (
        <div role="status" className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-[4500] px-4 py-2 rounded-lg text-sm text-white shadow-xl ${
          toast.type === 'success' ? 'bg-emerald-700' : toast.type === 'error' ? 'bg-red-700' : 'bg-ns-600'}`}>{toast.msg}</div>
      )}
    </div>
  )
}
