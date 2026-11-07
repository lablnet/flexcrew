import { useState } from 'react';
import { applyShock, concentration, type PositionValue } from '../../lib/financeScenarios.js';

const field = 'rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand';

/** What-if price moves and a concentration check, computed in the browser from the holdings on screen. */
export function ScenarioPanel({ positions, format }: { positions: readonly PositionValue[]; format: (n: number) => string }) {
  const [percent, setPercent] = useState('-10');
  const [scope, setScope] = useState('all');
  const filter = scope === 'all' ? undefined : scope.startsWith('cur:') ? { currency: scope.slice(4) } : { symbol: scope.slice(4) };
  const result = applyShock(positions, Number(percent) || 0, filter);
  const risk = concentration(positions);
  const currencies = [...new Set(positions.map((p) => p.currency))];

  if (!positions.length) return null;
  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <p className="m-0 text-xs font-medium text-subtle">Scenario &amp; concentration</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-subtle-light">
        <span>If</span>
        <select aria-label="Scenario scope" value={scope} onChange={(e) => setScope(e.target.value)} className={field}>
          <option value="all">everything</option>
          {currencies.map((c) => <option key={c} value={`cur:${c}`}>all {c} holdings</option>)}
          {positions.map((p) => <option key={p.symbol} value={`sym:${p.symbol}`}>{p.symbol}</option>)}
        </select>
        <span>moves</span>
        <input aria-label="Scenario percent" type="number" step="any" value={percent} onChange={(e) => setPercent(e.target.value)} className={`${field} w-20`} />
        <span>%</span>
      </div>
      <p className={`m-0 text-sm ${result.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`} aria-label="Scenario result">
        Portfolio {result.change >= 0 ? 'gains' : 'loses'} {format(Math.abs(result.change))} ({result.changePct.toFixed(1)}%) to {format(result.after)}
      </p>
      <p className="m-0 text-xs text-subtle-light" aria-label="Concentration">
        Largest position {risk.topSymbol} at {risk.topWeight.toFixed(1)}% · concentration index {Math.round(risk.hhi)} ({risk.level}) · {risk.byCurrency.map((c) => `${c.currency} ${c.weight.toFixed(0)}%`).join(', ')}
      </p>
    </div>
  );
}
