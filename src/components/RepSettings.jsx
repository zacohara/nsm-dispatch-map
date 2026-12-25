import { useEffect, useState } from 'react'
import { MARKETS } from '../../shared/markets.js'
import { updateReps } from '../lib/data'
import { findPlace } from '../lib/mapbox'
import { sortReps } from '../lib/utils'
import Icon from './Icon'
import RepAvatar from './RepAvatar'

const TIERS = [[1, 'Preferred'], [2, 'Standard'], [3, 'Backup']]
const shape = (r) => ({ active: r.active !== false, priority_tier: r.priority_tier ?? 2, home_town: r.home_town || '', market: r.market || 'Chicago' })

export default function RepSettings({ reps, onClose, onSaved, onFlash }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(reps.map(r => [r.id, shape(r)])))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (id, patch) => setDraft(d => ({ ...d, [id]: { ...d[id], ...patch } }))
  const updates = reps.flatMap(r => {
    const before = shape(r)
    const after = draft[r.id] || before
    const patch = Object.fromEntries(Object.entries(after).filter(([k, v]) => v !== before[k]))
    return Object.keys(patch).length ? [{ id: r.id, ...patch }] : []
  })

  const save = async () => {
    setSaving(true)
    try {
      const located = await Promise.all(updates.map(async (u) => {
        const town = u.home_town?.trim()
        if (!town) return u
        const hit = await findPlace(town)
        if (!hit) throw new Error(`Couldn't find "${town}". Try "Town, ST".`)
        return { ...u, home_lat: hit.lat, home_lng: hit.lng }
      }))
      await updateReps(located)
      await onSaved()
      onFlash(`Saved ${updates.length} rep${updates.length === 1 ? '' : 's'}`, 'success')
      onClose()
    } catch (e) {
      onFlash(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const sorted = [...sortReps(reps.filter(r => r.active !== false)), ...sortReps(reps.filter(r => r.active === false))]
  return (
    <div className="fixed inset-0 z-[4000] bg-black/70 grid place-items-center p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Reps" onClick={e => e.stopPropagation()}
        className="bg-mortar-900 border border-mortar-700 rounded-xl shadow-2xl w-full max-w-2xl max-h-[88dvh] flex flex-col">
        <header className="panel-head">
          <h2 className="panel-title">Reps</h2>
          <button type="button" onClick={onClose} className="icon-btn" aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="hidden sm:flex items-center gap-x-3 px-3 pt-2.5 pb-1.5 pr-5 text-xs text-mortar-300">
          <span className="flex-1">Runs appointments</span><span className="w-40">Home town</span><span className="w-[118px]">Market</span><span className="w-[104px]">Priority</span>
        </div>
        <ul className="flex-1 overflow-y-auto divide-y divide-mortar-800 px-3">
          {sorted.map(r => {
            const d = draft[r.id] || shape(r)
            return (
              <li key={r.id} className={`py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 ${d.active ? '' : 'opacity-60'}`}>
                <label className="flex items-center gap-2.5 flex-1 min-w-[180px] cursor-pointer">
                  <input type="checkbox" checked={d.active} onChange={e => set(r.id, { active: e.target.checked })} className="w-4 h-4 accent-ns-400" />
                  <RepAvatar rep={r} size={28} />
                  <span className="text-sm font-semibold text-cream">{r.name}</span>
                </label>
                <input
                  aria-label={`${r.name} home town`} value={d.home_town} placeholder="Home town, ST"
                  onChange={e => set(r.id, { home_town: e.target.value })}
                  className={`field w-40 ${d.active && !d.home_town.trim() ? 'border-amber-500/60' : ''}`}
                />
                <select aria-label={`${r.name} market`} value={d.market} onChange={e => set(r.id, { market: e.target.value })} className="field w-[118px]">
                  {Object.values(MARKETS).map(m => <option key={m.label}>{m.label}</option>)}
                </select>
                <select aria-label={`${r.name} priority`} value={d.priority_tier} onChange={e => set(r.id, { priority_tier: Number(e.target.value) })} className="field w-[104px]">
                  {TIERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </li>
            )
          })}
        </ul>
        <footer className="p-3 border-t border-mortar-800 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!updates.length || saving} onClick={save}>
            {saving ? 'Saving…' : 'Save reps'}
          </button>
        </footer>
      </div>
    </div>
  )
}
