import { useEffect, useMemo, useRef, useState } from 'react'
import { suggestSlots } from '../lib/data'
import { suggestAddresses } from '../lib/mapbox'
import { fmtLongDate, fmtShortDate, sortReps } from '../lib/utils'
import RepAvatar from './RepAvatar'

const WHEN = [['any', 'Any day'], ['today', 'Today'], ['next3', 'Next 3 days'], ['later', '4+ days out']]
const SHOW = 6

export function appointmentText({ customer, address, rep, slot }) {
  const title = `Estimate appointment ${slot.slot_start.replace(':00', '')} - ${customer.trim() ? `${customer.trim()}, ` : ''}${address.split(',')[0]}`
  return {
    title,
    full: [title, `Rep: ${rep?.name || ''}`, `When: ${fmtLongDate(slot.day)}, ${slot.slot_start} to ${slot.slot_end}`, `Address: ${address}`].join('\n'),
  }
}

function AddressField({ value, onType, onPick }) {
  const [options, setOptions] = useState([])
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const picked = useRef(value) // text we already have coordinates for; don't look it up again

  useEffect(() => {
    // Old matches never outlive the text they were for.
    setOptions([])
    const q = value.trim()
    if (q.length < 3 || value === picked.current) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      suggestAddresses(q, ctrl.signal).then(list => { setOptions(list); setActive(0) }).catch(() => {})
    }, 200)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [value])

  const choose = (o) => { picked.current = o.address; setOptions([]); setOpen(false); onPick(o) }
  const show = open && options.length > 0

  return (
    <div className="relative">
      <input
        id="lead-address" autoFocus autoComplete="off" spellCheck={false} value={value} placeholder="Start typing the address"
        role="combobox" aria-expanded={show} aria-controls="lead-address-options" className="field w-full text-base"
        onChange={e => { onType(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (!show) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, options.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)) }
          if (e.key === 'Enter') { e.preventDefault(); choose(options[active]) }
          if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) }
        }}
      />
      {show && (
        <ul id="lead-address-options" role="listbox" className="absolute z-20 left-0 right-0 mt-1 rounded-lg border border-mortar-600 bg-mortar-900 shadow-2xl overflow-hidden">
          {options.map((o, i) => (
            <li key={o.id} role="option" aria-selected={i === active} onMouseDown={e => e.preventDefault()} onClick={() => choose(o)}
              onMouseEnter={() => setActive(i)}
              className={`px-3 py-2 cursor-pointer ${i === active ? 'bg-ns-800' : ''}`}>
              <span className="block text-sm font-semibold text-cream">{o.street}</span>
              <span className="block text-xs text-mortar-300">{o.area}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Slot({ slot, rep, best, selected, onSelect, onHover, children }) {
  const tone = slot.added_miles < 5 ? 'text-emerald-300' : slot.added_miles < 20 ? 'text-amber-300' : 'text-red-300'
  return (
    <li className={`rounded-lg border ${selected ? 'border-ns-400 bg-ns-900/60' : 'border-mortar-800 bg-mortar-950 hover:border-mortar-600'}`}
      onMouseEnter={() => onHover(slot)} onMouseLeave={() => onHover(null)}>
      <button type="button" aria-expanded={selected} onClick={() => onSelect(selected ? null : slot)} className="w-full text-left p-2.5 flex gap-2.5">
        <RepAvatar rep={rep} size={36} />
        <span className="min-w-0 flex-1">
          <span className="flex justify-between gap-2">
            <span className="text-sm font-bold text-cream truncate">{rep?.name}</span>
            {best && <span className="pill bg-emerald-500/20 text-emerald-300">Best fit</span>}
          </span>
          <span className="block text-sm text-cream">{fmtShortDate(slot.day)}, <strong>{slot.slot_start}</strong></span>
          <span className="block text-xs text-mortar-300 truncate">{slot.where}</span>
          <span className={`block text-xs font-semibold ${tone}`}>
            {slot.live_drive && !slot.base_approx ? '' : '~'}{Math.round(slot.added_miles)} mi, {slot.added_drive_min} min extra driving
          </span>
          {slot.base_approx && <span className="block text-[11px] text-mortar-500">No home town on file, so distance is a guess</span>}
          {slot.untimed > 0 && <span className="block text-[11px] text-amber-300">Also has {slot.untimed} visit{slot.untimed === 1 ? '' : 's'} with no time set</span>}
        </span>
      </button>
      {selected && children}
    </li>
  )
}

export default function LeadPanel({ reps, result, onResult, selected, onSelect, onHover, onClose, onFlash }) {
  const [text, setText] = useState(result?.address || '')
  const [place, setPlace] = useState(result ? { address: result.address, lat: result.lat, lng: result.lng } : null)
  const [customer, setCustomer] = useState('')
  const [hours, setHours] = useState(result?.duration_hrs || 1)
  const [onlyReps, setOnlyReps] = useState([])
  const [when, setWhen] = useState('any')
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState(null)
  const [all, setAll] = useState(false)
  const run = useRef(0)
  const resultsRef = useRef(null)
  useEffect(() => { if (result) resultsRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [result])

  const search = async (over = {}) => {
    const s = { place, text, hours, onlyReps, ...over }
    const address = s.place?.address || s.text.trim()
    if (address.length < 5) return
    const mine = ++run.current
    setSearching(true); setError(null); setAll(false); onSelect(null); onHover(null)
    try {
      const r = await suggestSlots({
        address, lat: s.place?.lat, lng: s.place?.lng, duration_hrs: s.hours, rep_ids: s.onlyReps, per_rep: s.onlyReps.length > 0,
      })
      if (mine === run.current) onResult(r)
    } catch (e) {
      if (mine === run.current) { setError(e.message); onResult(null) }
    } finally {
      if (mine === run.current) setSearching(false)
    }
  }

  const reset = () => { run.current++; setSearching(false); setText(''); setPlace(null); setCustomer(''); setError(null); setWhen('any'); onResult(null); onSelect(null); onHover(null) }
  const copy = async (value, what) => {
    try { await navigator.clipboard.writeText(value); onFlash(`${what} copied`, 'success') }
    catch { onFlash("Couldn't copy. Select the text instead.", 'error') }
  }

  const slots = result?.suggestions || []
  const matching = useMemo(() => {
    if (when !== 'any') return slots.filter(s => s.bucket === when)
    if (result?.per_rep) return slots
    // Keep the overall list a comparison between reps, not one rep's whole week.
    const shown = {}
    return slots.filter(s => (shown[s.rep_id] = (shown[s.rep_id] || 0) + 1) <= 2)
  }, [slots, when, result])
  const visible = all ? matching : matching.slice(0, SHOW)
  const toggleRep = (id) => {
    const next = onlyReps.includes(id) ? onlyReps.filter(x => x !== id) : [...onlyReps, id]
    setOnlyReps(next)
    if (result) search({ onlyReps: next })
  }

  return (
    <section className="flex flex-col h-full" aria-label="Find a rep for a lead">
      <header className="panel-head">
        <h2 className="panel-title">Book a lead</h2>
        <div className="flex items-center gap-2">
          {(result || text) && <button type="button" className="link text-xs" onClick={reset}>New lead</button>}
          <button type="button" onClick={onClose} className="icon-btn" aria-label="Close">✕</button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <form className="p-3 space-y-3 border-b border-mortar-800" onSubmit={e => { e.preventDefault(); search() }}>
          <div>
            <label htmlFor="lead-address" className="label">Address</label>
            <AddressField key={result ? 'set' : 'new'} value={text}
              onType={v => { setText(v); setPlace(null) }}
              onPick={o => { setText(o.address); setPlace(o); search({ place: o }) }} />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label htmlFor="lead-name" className="label">Customer (optional)</label>
              <input id="lead-name" value={customer} onChange={e => setCustomer(e.target.value)} className="field w-full" autoComplete="off" />
            </div>
            <div>
              <label htmlFor="lead-hours" className="label">Length</label>
              <select id="lead-hours" value={hours} className="field"
                onChange={e => { const h = Number(e.target.value); setHours(h); if (result) search({ hours: h }) }}>
                {[0.5, 1, 1.5, 2, 3, 4].map(h => <option key={h} value={h}>{h === 0.5 ? '30 min' : `${h} hr`}</option>)}
              </select>
            </div>
          </div>
          <details>
            <summary className="text-xs text-ns-300 cursor-pointer">
              {onlyReps.length ? `Only ${onlyReps.length} rep${onlyReps.length === 1 ? '' : 's'} selected` : 'All reps. Limit to certain reps'}
            </summary>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {sortReps(reps).map(r => (
                <button key={r.id} type="button" aria-pressed={onlyReps.includes(r.id)} onClick={() => toggleRep(r.id)}
                  className={`px-2 py-1 rounded-full border text-xs ${onlyReps.includes(r.id) ? 'bg-ns-500 border-ns-300 text-white' : 'border-mortar-700 text-mortar-300 hover:border-mortar-500'}`}>
                  {r.name}
                </button>
              ))}
            </div>
          </details>
          {!result && (
            <button type="submit" className="btn-primary w-full" disabled={searching || text.trim().length < 5}>
              {searching ? 'Checking calendars…' : 'Find openings'}
            </button>
          )}
        </form>

        <div className="p-3" aria-live="polite" ref={resultsRef}>
          {error && <p className="text-sm text-red-300">{error}</p>}
          {searching && result && <p className="text-sm text-mortar-300 mb-2">Checking calendars…</p>}
          {!result && !error && !searching && (
            <p className="text-sm text-mortar-300">Type the lead's address. You'll get open times from the closest reps, with days off, booked visits and drive time already accounted for.</p>
          )}
          {result && !searching && (
            <>
              <div role="group" aria-label="When" className="flex flex-wrap gap-1 mb-3">
                {WHEN.map(([k, label]) => {
                  const n = k === 'any' ? slots.length : slots.filter(s => s.bucket === k).length
                  return (
                    <button key={k} type="button" disabled={!n} aria-pressed={when === k} onClick={() => { setWhen(k); setAll(false) }}
                      className={`px-2.5 py-1 rounded-full border text-xs disabled:opacity-40 ${when === k ? 'bg-ns-500 border-ns-300 text-white' : 'border-mortar-700 text-mortar-300'}`}>
                      {label}
                    </button>
                  )
                })}
              </div>
              {!slots.length && (
                <p className="text-sm text-mortar-300">
                  No openings in the next 14 days within range of this address{onlyReps.length ? ' for the reps you picked. Try all reps.' : '. Check that the city is right, or try a shorter visit.'}
                </p>
              )}
              <ul className="space-y-1.5">
                {visible.map(s => {
                  const rep = reps.find(r => r.id === s.rep_id)
                  const isSel = selected?.rep_id === s.rep_id && selected?.day === s.day
                  const words = isSel ? appointmentText({ customer, address: result.address, rep, slot: s }) : null
                  return (
                    <Slot key={`${s.rep_id}-${s.day}`} slot={s} rep={rep} best={s === slots[0]} selected={isSel} onSelect={onSelect} onHover={onHover}>
                      {isSel && (
                        <div className="px-2.5 pb-2.5 space-y-2">
                          {s.flex_until && <p className="text-xs text-mortar-300">Can start any time from {s.flex_until.from} to {s.flex_until.to}.</p>}
                          <p className="text-xs text-cream bg-mortar-950 border border-mortar-700 rounded-md p-2 select-all break-words">{words.title}</p>
                          <div className="flex gap-2">
                            <button type="button" className="btn-primary flex-1" onClick={() => copy(words.title, 'Task title')}>Copy title</button>
                            <button type="button" className="btn flex-1" onClick={() => copy(words.full, 'Details')}>Copy all details</button>
                          </div>
                          <p className="text-[11px] text-mortar-500">Book it in JobTread. It shows up here within 15 minutes, or right away if you hit Refresh.</p>
                        </div>
                      )}
                    </Slot>
                  )
                })}
              </ul>
              {matching.length > SHOW && !all && (
                <button type="button" className="btn w-full mt-2" onClick={() => setAll(true)}>Show {matching.length - SHOW} more</button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}
