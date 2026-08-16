import { Activity, Settings2 } from 'lucide-react';
import type { FinanceHolding } from '@flexcrew/core/types/finance.js';
import { usePortfolioRisk } from '../../hooks/usePortfolioRisk.js';
import { financeButton, financeCard } from './styles.js';

interface PortfolioRiskPanelProps {
  holdings: FinanceHolding[];
  currency: string;
  onOpenSettings: () => void;
}

/** Portfolio-level risk and value over time. Presentational; data and formatting come from the hook and lib. */
export function PortfolioRiskPanel({ holdings, currency, onOpenSettings }: PortfolioRiskPanelProps) {
  const risk = usePortfolioRisk(holdings, currency);
  const { view } = risk;

  return (
    <section className={financeCard} aria-label="Portfolio risk">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold m-0">Portfolio risk</h2>
        <button type="button" className={financeButton} disabled={!risk.canMeasure} onClick={() => void risk.measure()}>
          <Activity size={13} />{risk.loading ? 'Measuring…' : view ? 'Measure again' : 'Measure portfolio'}
        </button>
      </div>
      {!view && !risk.failure && <p className="m-0 text-xs text-zinc-400">See how the holdings you have today would have moved over the last few months: return, ups and downs, the largest fall, and which holdings move together.</p>}
      {risk.failure && (
        <div role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200 space-y-2">
          <p className="m-0">{risk.failure.message}</p>
          {risk.failureNeedsSettings && <button type="button" className={financeButton} onClick={onOpenSettings}><Settings2 size={13} />Open market data settings</button>}
        </div>
      )}
      {view && (
        <div className="space-y-3 text-xs">
          <p className="m-0 text-zinc-400">{view.period}</p>
          {view.chart && (
            <figure className="m-0 space-y-1">
              <svg viewBox={`0 0 ${view.chart.width} ${view.chart.height}`} className="h-16 w-full text-indigo-300" role="img" aria-label="Portfolio value over time" preserveAspectRatio="none">
                <path d={view.chart.path} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              </svg>
              <figcaption className="flex justify-between gap-2 text-zinc-500"><span>{view.chart.startLabel}</span><span>{view.chart.endLabel}</span></figcaption>
            </figure>
          )}
          <dl className="m-0 grid grid-cols-3 gap-2">
            {view.headline.map((item) => (
              <div key={item.label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 min-w-0">
                <dt className="text-[10px] text-zinc-500">{item.label}</dt>
                <dd className="m-0 mt-2 break-words font-medium text-zinc-100">{item.value}</dd>
              </div>
            ))}
          </dl>
          <table className="w-full text-left">
            <thead className="text-zinc-500"><tr>{['Holding', 'Weight', 'Return', 'Volatility'].map((label) => <th key={label} className="p-1.5 font-normal">{label}</th>)}</tr></thead>
            <tbody>{view.holdings.map((row) => <tr key={row.symbol} className="border-t border-white/5"><td className="p-1.5">{row.symbol}</td><td className="p-1.5">{row.weight}</td><td className="p-1.5">{row.periodReturn}</td><td className="p-1.5">{row.volatility}</td></tr>)}</tbody>
          </table>
          {view.correlation && (
            <div className="space-y-1">
              <p className="m-0 text-zinc-400">How the holdings move together (1 = always together, 0 = unrelated, −1 = opposite)</p>
              <div className="overflow-auto">
                <table className="text-left">
                  <thead className="text-zinc-500"><tr><th className="p-1.5" />{view.correlation.symbols.map((symbol) => <th key={symbol} className="p-1.5 font-normal">{symbol}</th>)}</tr></thead>
                  <tbody>{view.correlation.rows.map((row) => <tr key={row.symbol} className="border-t border-white/5"><th className="p-1.5 font-normal text-zinc-500">{row.symbol}</th>{row.cells.map((cell, index) => <td key={index} className="p-1.5">{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          )}
          {view.excluded.map((line) => <p key={line} className="m-0 text-amber-300">{line}</p>)}
          {view.notes.map((note) => <p key={note} className="m-0 text-zinc-500">{note}</p>)}
        </div>
      )}
    </section>
  );
}
