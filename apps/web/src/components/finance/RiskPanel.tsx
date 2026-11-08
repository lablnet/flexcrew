import { useMarketRisk } from '../../hooks/useMarketRisk.js';

/** Volatility, worst fall and one-day loss measured from each holding's recent daily prices. */
export function RiskPanel({ positions }: { positions: ReadonlyArray<{ symbol: string; valueBase: number }> }) {
  const market = useMarketRisk();
  if (!positions.length) return null;
  const r = market.risk;
  return (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 text-xs font-medium text-subtle">Historical risk</p>
        <button type="button" disabled={market.busy} onClick={() => void market.analyse(positions)}
          className="cursor-pointer rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-40">{market.busy ? 'Loading prices…' : r ? 'Measure again' : 'Measure risk'}</button>
      </div>
      {market.error && <p className="m-0 text-xs text-amber-300">{market.error}</p>}
      {r && (
        <>
          <p className="m-0 text-sm text-white" aria-label="Risk summary">
            Volatility {r.volatilityPct.toFixed(1)}% a year · worst fall {r.maxDrawdownPct.toFixed(1)}% · lose {r.var95Pct.toFixed(1)}% or more in a day about 1 day in 20 ({r.days} trading days, today's holdings replayed)
          </p>
          <p className="m-0 text-xs text-subtle-light">{r.perHolding.map((h) => `${h.symbol} ${h.volatilityPct.toFixed(0)}%`).join(' · ')}{r.excluded.length ? ` · left out (too little history): ${r.excluded.join(', ')}` : ''}</p>
        </>
      )}
      <p className="m-0 text-3xs text-subtle-dim">Prices from Stooq. Past moves do not predict future ones.</p>
    </div>
  );
}
