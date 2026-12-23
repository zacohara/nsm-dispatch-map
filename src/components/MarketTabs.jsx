import { MARKETS } from '../../shared/markets.js'

// Chicago and Milwaukee are always there. Other markets appear when they have
// work in the window, so the bar stays short.
export default function MarketTabs({ market, onChange, counts }) {
  const keys = Object.keys(MARKETS).filter(k => k === 'chicago' || k === 'milwaukee' || k === market || counts[k] > 0)
  const tabs = [{ key: 'all', label: 'All', short: 'All' }, ...keys.map(k => ({ key: k, ...MARKETS[k] }))]
  return (
    <div role="group" aria-label="Market" className="flex items-center gap-0.5 bg-mortar-950/60 border border-mortar-800 rounded-lg p-0.5">
      {tabs.map(t => (
        <button
          key={t.key} type="button" onClick={() => onChange(t.key)} aria-pressed={market === t.key}
          className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
            market === t.key ? 'bg-ns-500 text-white' : 'text-mortar-300 hover:bg-mortar-800'}`}
        >
          <span className="hidden xl:inline">{t.label}</span>
          <span className="xl:hidden">{t.short}</span>
        </button>
      ))}
    </div>
  )
}
