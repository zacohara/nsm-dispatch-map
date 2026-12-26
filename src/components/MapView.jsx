import { useEffect, useMemo, useRef } from 'react'
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import { MARKETS } from '../../shared/markets.js'
import { routeStops, routeTotals } from '../lib/recommender'
import { fmtRange, fmtTime, initials, jobUrl, typeLabel } from '../lib/utils'
import { MAPBOX_TOKEN } from '../lib/mapbox'
import Icon, { HOME_SVG } from './Icon'
import RepAvatar from './RepAvatar'

// Default frame: Chicago through Milwaukee, where most of the work is.
const HOME_FRAME = [[41.6, -88.4], [43.2, -87.5]]
const NEUTRAL = '#6d675d'

// Same Mapbox key as the address search. Plain OpenStreetMap if it's ever missing.
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
const TILES = MAPBOX_TOKEN
  ? {
    url: `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`,
    tileSize: 512, zoomOffset: -1, maxZoom: 20,
    attribution: `&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> ${OSM_CREDIT} <a href="https://www.mapbox.com/map-feedback/">Improve this map</a>`,
  }
  : { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, attribution: OSM_CREDIT }

const divIcon = (html, size, anchorY = size / 2) => L.divIcon({
  className: '', html, iconSize: [size, size], iconAnchor: [size / 2, anchorY], popupAnchor: [0, -anchorY + 4],
})
const pinIcon = (color, label, { faded, orphan, border } = {}) => divIcon(
  `<div class="dispatch-pin${faded ? ' dimmed' : ''}${orphan ? ' orphan' : ''}" style="background:${color};border-color:${border || '#f4f1ea'}"><span>${label}</span></div>`, 30, 30)
const smallIcon = (color, kind) => divIcon(`<div class="small-pin ${kind}" style="background:${color}"></div>`, 14)
const stopIcon = (color, label, big) => {
  const size = big ? 42 : 34
  return divIcon(`<div class="route-pin${big ? ' highlighted' : ''}" style="background:${color};width:${size}px;height:${size}px"><span>${label}</span></div>`, size)
}
const homeIcon = (color, idle) => divIcon(`<div class="home-pin compact active${idle ? ' idle' : ''}" style="background:${idle ? '#4a5263' : color}"><span>${HOME_SVG}</span></div>`, 22)
const leadIcon = divIcon('<div class="fit-pin"></div>', 36)

// Moves the map only when `view` changes identity, never because data refreshed
// underneath someone who is looking at it.
function Camera({ points, view, zoom = 13 }) {
  const map = useMap()
  const latest = useRef(points)
  latest.current = points
  useEffect(() => {
    const valid = latest.current.filter(p => p?.[0] != null && p?.[1] != null)
    if (!valid.length) return
    map.fitBounds(L.latLngBounds(valid), { padding: [50, 50], maxZoom: zoom, animate: true })
  }, [view, map, zoom])
  return null
}

// Leaflet doesn't notice when a side panel opens and its box changes size.
function KeepSized() {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

function TaskPopup({ task, rep, stop }) {
  const url = jobUrl(task.jt_job_id)
  return (
    <Popup autoPanPadding={[30, 50]}>
      <div className="w-60 space-y-1.5">
        <div className="text-[11px] text-mortar-500">
          {[stop, typeLabel(task.task_category), task.job_status].filter(Boolean).join(', ')}
        </div>
        <div className="text-sm font-bold text-cream leading-tight">{task.job_name}</div>
        {task.task_description && task.task_description !== task.job_name && <div className="text-xs text-mortar-300">{task.task_description}</div>}
        <div className="text-xs text-mortar-300">{task.job_address || 'No address'}</div>
        <div className="flex items-center gap-2 pt-1.5 border-t border-mortar-800">
          <RepAvatar rep={rep} size={28} />
          <div>
            <div className="text-xs font-semibold text-cream">{rep?.name || 'No rep assigned'}</div>
            <div className="text-xs text-mortar-300">{fmtRange(task)}</div>
          </div>
        </div>
        {task.lead_score && <div className="text-xs">{task.lead_score}</div>}
        {url && <a className="link inline-flex items-center gap-1 pt-1 text-xs" href={url} target="_blank" rel="noopener noreferrer">Open in JobTread<Icon name="open" size={13} /></a>}
      </div>
    </Popup>
  )
}

function Route({ positions, color }) {
  if (positions.length < 2) return null
  return (
    <>
      <Polyline positions={positions} pathOptions={{ color, weight: 5, opacity: 0.6 }} />
      <Polyline positions={positions} pathOptions={{ color, weight: 5, dashArray: '2 14', lineCap: 'round', className: 'route-line-flow' }} />
    </>
  )
}

function TaskMarker({ task, rep, icon, stop, z = 0, onSelect, open }) {
  const ref = useRef(null)
  useEffect(() => { if (open) ref.current?.openPopup() }, [open])
  return (
    <Marker ref={ref} position={[task.lat, task.lng]} icon={icon} zIndexOffset={z} eventHandlers={{ click: () => onSelect?.(task.id) }}>
      <TaskPopup task={task} rep={rep} stop={stop} />
    </Marker>
  )
}

const homeOf = (rep) => (rep?.home_lat != null ? [rep.home_lat, rep.home_lng] : null)

export default function MapView({ reps, allReps, dayTasks, day, market, layers, selectedRepId, selectedTaskId, onSelectTask, lead, slots, slot }) {
  const repOf = useMemo(() => new Map(allReps.map(r => [r.id, r])), [allReps])
  const mapped = useMemo(() => dayTasks.filter(t => t.lat != null && t.kind !== 'hold'), [dayTasks])
  const visits = mapped.filter(t => t.kind === 'visit')
  const extras = mapped.filter(t => (t.kind === 'call' && layers.calls) || (t.kind === 'crew' && layers.crew))

  const previewRep = slot ? repOf.get(slot.rep_id) : null
  const routeRep = !slot && !lead && selectedRepId ? repOf.get(selectedRepId) : null
  const mode = previewRep && lead ? 'preview' : lead ? 'lead' : routeRep ? 'route' : 'day'

  const stops = mode === 'route' ? routeStops(routeRep.id, mapped) : []
  const totals = mode === 'route' ? routeTotals(routeRep, stops) : null
  const previewStops = mode === 'preview'
    ? [...slot.day_stops.slice(0, slot.insert_index), { id: 'new', lat: lead.lat, lng: lead.lng, isNew: true }, ...slot.day_stops.slice(slot.insert_index)]
    : []
  const loop = (rep, list) => {
    const home = homeOf(rep)
    return [home, ...list.map(s => [s.lat, s.lng]), home].filter(Boolean)
  }

  const frame = market === 'all' ? HOME_FRAME : MARKETS[market].bounds
  const selectedTask = selectedTaskId ? mapped.find(t => t.id === selectedTaskId) : null
  const leadHomes = useMemo(() => {
    const ids = new Set((slots || []).slice(0, 6).map(s => s.rep_id))
    return reps.filter(r => ids.has(r.id) && homeOf(r))
  }, [slots, reps])

  let camera = { view: `day-${market}`, points: frame }
  if (mode === 'preview') camera = { view: `slot-${slot.rep_id}-${slot.day}`, points: loop(previewRep, previewStops) }
  else if (mode === 'lead') camera = { view: `lead-${lead.lat},${lead.lng}`, points: [[lead.lat, lead.lng], ...leadHomes.map(homeOf)] }
  else if (mode === 'route' && stops.length) camera = { view: `route-${routeRep.id}-${day}`, points: loop(routeRep, stops) }
  if (selectedTask && mode !== 'preview' && mode !== 'lead') camera = { view: `task-${selectedTask.id}`, points: [[selectedTask.lat, selectedTask.lng]], zoom: 12 }

  const busyIds = new Set(visits.map(t => t.crew_id))
  return (
    <div className="h-full w-full relative">
      {(mode === 'route' || mode === 'preview') && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[500] max-w-[80%] pointer-events-none rounded-lg bg-mortar-900/95 shadow-xl px-3 py-2 flex items-center gap-2.5 text-xs text-mortar-300">
          <RepAvatar rep={previewRep || routeRep} size={24} />
          <span className="font-bold text-cream whitespace-nowrap">{(previewRep || routeRep).name}</span>
          <span>
            {mode === 'preview' ? `${slot.slot_start}, +${Math.round(slot.added_miles)} mi`
              : stops.length ? `${stops.length} stop${stops.length === 1 ? '' : 's'}, ~${totals.miles} mi, ~${Math.floor(totals.minutes / 60)}h ${totals.minutes % 60}m driving`
                : 'No visits this day'}
          </span>
        </div>
      )}

      <MapContainer bounds={frame} zoomSnap={0.5} className="h-full w-full">
        <TileLayer {...TILES} />
        <KeepSized />
        <Camera {...camera} />

        {mode === 'day' && reps.filter(homeOf).map(rep => (
          <Marker key={`home-${rep.id}`} position={homeOf(rep)} icon={homeIcon(rep.color, !busyIds.has(rep.id))} zIndexOffset={-200}>
            <Popup><strong>{rep.name}</strong><br />{rep.home_town}</Popup>
          </Marker>
        ))}
        {mode === 'lead' && leadHomes.map(rep => (
          <Marker key={`home-${rep.id}`} position={homeOf(rep)} icon={homeIcon(rep.color, false)}>
            <Popup><strong>{rep.name}</strong><br />{rep.home_town}</Popup>
          </Marker>
        ))}
        {mode === 'route' && homeOf(routeRep) && <Marker position={homeOf(routeRep)} icon={homeIcon(routeRep.color, false)} />}
        {mode === 'preview' && homeOf(previewRep) && <Marker position={homeOf(previewRep)} icon={homeIcon(previewRep.color, false)} />}

        {mode !== 'preview' && extras.map(t => {
          const rep = repOf.get(t.crew_id)
          return <TaskMarker key={t.id} task={t} rep={rep} icon={smallIcon(rep?.color || NEUTRAL, t.kind)} z={-100} onSelect={onSelectTask} open={t.id === selectedTaskId} />
        })}

        {mode !== 'preview' && visits.filter(t => !stops.includes(t)).map(t => {
          const rep = repOf.get(t.crew_id)
          return (
            <TaskMarker key={t.id} task={t} rep={rep} onSelect={onSelectTask} z={t.id === selectedTaskId ? 1000 : 0} open={mode !== 'route' && t.id === selectedTaskId}
              icon={pinIcon(rep?.color || NEUTRAL, rep ? initials(rep.name) : '!', { faded: mode !== 'day', orphan: !t.crew_id, border: !t.crew_id ? '#fbbf24' : null })} />
          )
        })}

        {mode === 'route' && (
          <>
            <Route positions={loop(routeRep, stops)} color={routeRep.color} />
            {stops.map((t, i) => (
              <TaskMarker key={`stop-${t.id}`} task={t} rep={routeRep} stop={`Stop ${i + 1} of ${stops.length}`} z={500 + i} onSelect={onSelectTask}
                icon={stopIcon(routeRep.color, i + 1, t.id === selectedTaskId)} open={t.id === selectedTaskId} />
            ))}
          </>
        )}

        {mode === 'preview' && (
          <>
            <Route positions={loop(previewRep, previewStops)} color={previewRep.color} />
            {previewStops.map((s, i) => !s.isNew && (
              <Marker key={s.id} position={[s.lat, s.lng]} icon={stopIcon(previewRep.color, i + 1)} zIndexOffset={500}>
                <Popup><strong>{s.job_name}</strong><br />{s.job_address}<br />{fmtTime(s.start_time)}</Popup>
              </Marker>
            ))}
          </>
        )}

        {lead && (
          <Marker position={[lead.lat, lead.lng]} icon={leadIcon} zIndexOffset={2000}>
            <Tooltip permanent direction="top" offset={[0, -18]} className="lead-callout">{lead.address.split(',').slice(0, 2).join(',')}</Tooltip>
          </Marker>
        )}
      </MapContainer>
    </div>
  )
}
