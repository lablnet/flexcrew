import { useState, type FormEvent } from 'react';
import { Download, Plus, Trash2, TrendingUp, Wallet } from 'lucide-react';
import { InlineError, PageHeader, SegmentedControl } from '@flexcrew/ui';
import { RiskPanel } from '../components/finance/RiskPanel.js';
import { ScenarioPanel } from '../components/finance/ScenarioPanel.js';
import { StudioAiBar } from '../components/chat/StudioAiBar.js';
import { useFinance } from '../hooks/useFinance.js';

const CURRENCIES: ReadonlyArray<readonly ['USD' | 'EUR' | 'GBP', string]> = [
  ['USD', 'USD'],
  ['EUR', 'EUR'],
  ['GBP', 'GBP'],
];

/** Web Finance: multi-currency portfolio holdings, live Frankfurter FX conversion, and P&L summary. */
export function FinancePage() {
  const fin = useFinance();
  const [symbol, setSymbol] = useState('');
  const [shares, setShares] = useState('10');
  const [avgCost, setAvgCost] = useState('100');
  const [price, setPrice] = useState('110');
  const [currency, setCurrency] = useState('USD');
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!symbol.trim()) return;
    fin.addHolding({ symbol, shares: Number(shares) || 0, avgCost: Number(avgCost) || 0, price: Number(price) || 0, currency });
    setSymbol('');
  };

  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: fin.baseCurrency }).format(n);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        variant="pane"
        icon={Wallet}
        title="Finance"
        subtitle={fin.fxDate ? `Multi-currency portfolio · FX via Frankfurter (${fin.fxDate})` : 'Multi-currency portfolio & valuation'}
        actions={
          <div className="flex items-center gap-2">
            <SegmentedControl label="Base currency" value={fin.baseCurrency} options={CURRENCIES} onChange={fin.setBaseCurrency} />
            <button type="button" disabled={refreshing} onClick={() => { setRefreshing(true); void fin.refreshPrices().then((missing) => setNote(missing.length ? `No price found for ${missing.join(', ')}` : 'Prices updated')).finally(() => setRefreshing(false)); }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-subtle-light hover:text-white disabled:opacity-40">
              {refreshing ? 'Refreshing…' : 'Refresh prices'}
            </button>
            <button type="button" onClick={fin.exportCsv}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-subtle-light hover:text-white">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
        {note && <p role="status" className="m-0 text-xs text-subtle-light">{note}</p>}
        {fin.fxError && <InlineError title="Exchange rates unavailable" message={`${fin.fxError}. Holdings not in ${fin.baseCurrency} are left out of the totals.`} />}
        {!fin.fxError && fin.notConverted.length > 0 && (
          <p role="status" className="m-0 text-xs text-amber-300">
            Not converted (no exchange rate): {fin.notConverted.map((h) => `${h.symbol} (${h.currency})`).join(', ')}. Excluded from the totals.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-surface-card p-4">
            <p className="m-0 text-xs text-subtle">Total Value</p>
            <p className="m-0 mt-1 text-2xl font-semibold text-white">{fmt(fin.totals.value)}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface-card p-4">
            <p className="m-0 text-xs text-subtle">Cost Basis</p>
            <p className="m-0 mt-1 text-2xl font-semibold text-white">{fmt(fin.totals.cost)}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface-card p-4">
            <p className="m-0 flex items-center gap-1 text-xs text-subtle"><TrendingUp className="h-3.5 w-3.5" /> Unrealized P&amp;L</p>
            <p className={`m-0 mt-1 text-2xl font-semibold ${fin.totals.gain >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {fmt(fin.totals.gain)} <span className="text-sm font-normal">({fin.totals.gainPct.toFixed(1)}%)</span>
            </p>
          </div>
        </div>

        {fin.convertedRows.length > 0 && fin.totals.value > 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-2">
            <p className="m-0 text-xs font-medium text-subtle">Portfolio Allocation &amp; Concentration</p>
            <div className="flex flex-wrap gap-2">
              {fin.convertedRows.map((r) => {
                const weight = (r.valueBase / fin.totals.value) * 100;
                return (
                  <span key={r.id} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-surface-card px-2.5 py-1 text-xs text-white">
                    <span className="font-semibold">{r.symbol}</span>
                    <span className="text-subtle">{weight.toFixed(1)}%</span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <RiskPanel positions={fin.convertedRows.map((r) => ({ symbol: r.symbol, valueBase: r.valueBase }))} />

        <ScenarioPanel positions={fin.convertedRows.map((r) => ({ symbol: r.symbol, currency: r.currency, valueBase: r.valueBase }))} format={fmt} />

        <form onSubmit={submit} className="grid gap-2 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:grid-cols-6">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Ticker (NVDA)"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none focus:border-brand" />
          <input type="number" step="any" value={shares} onChange={(e) => setShares(e.target.value)} placeholder="Shares"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none focus:border-brand" />
          <input type="number" step="any" value={avgCost} onChange={(e) => setAvgCost(e.target.value)} placeholder="Avg Cost"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none focus:border-brand" />
          <input type="number" step="any" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none focus:border-brand" />
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}
            className="rounded-lg border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none">
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </select>
          <button type="submit" disabled={!symbol.trim()}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border-0 bg-brand px-3 py-1.5 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>

        <div className="overflow-auto rounded-2xl border border-white/10 bg-white/[0.02]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-surface-sidebar text-subtle">
              <tr>
                <th className="border-b border-white/10 px-4 py-2.5 font-medium">Symbol</th>
                <th className="border-b border-white/10 px-4 py-2.5 text-right font-medium">Shares</th>
                <th className="border-b border-white/10 px-4 py-2.5 text-right font-medium">Price</th>
                <th className="border-b border-white/10 px-4 py-2.5 text-right font-medium">Value ({fin.baseCurrency})</th>
                <th className="border-b border-white/10 px-4 py-2.5 text-right font-medium">Return</th>
                <th className="border-b border-white/10 px-4 py-2.5 text-right font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-white">
              {fin.rows.map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.03]">
                  <td className="px-4 py-2.5 font-semibold">{row.symbol} <span className="ml-1 text-3xs font-normal text-subtle-dim">{row.currency}</span></td>
                  <td className="px-4 py-2.5 text-right font-mono">{row.shares}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{row.price.toFixed(2)} {row.currency}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{row.valueBase === null ? 'Not converted' : fmt(row.valueBase)}</td>
                  <td className={`px-4 py-2.5 text-right font-mono ${(row.gainBase ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {row.gainPct === null ? '—' : `${row.gainPct >= 0 ? '+' : ''}${row.gainPct.toFixed(1)}%`}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button type="button" aria-label={`Remove ${row.symbol}`} onClick={() => fin.removeHolding(row.id)}
                      className="cursor-pointer border-0 bg-transparent p-1 text-subtle hover:text-red-300">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <StudioAiBar
        mode="finance"
        onChanged={fin.reload}
        placeholder="Ask Finance AI about your portfolio (e.g. 'Analyze my currency exposure and top holdings')…"
        systemPrompt="You are FlexCrew Finance Analyst. Give concise, structured portfolio insights based strictly on the provided holdings and totals."
        context={`Base currency: ${fin.baseCurrency}. Total value: ${fmt(fin.totals.value)}, P&L: ${fmt(fin.totals.gain)} (${fin.totals.gainPct.toFixed(1)}%). Holdings: ${JSON.stringify(fin.convertedRows.map((r) => ({ symbol: r.symbol, shares: r.shares, price: r.price, currency: r.currency, valueBase: Math.round(r.valueBase), gainPct: Number(r.gainPct.toFixed(1)) })))}`}
      />
    </div>
  );
}
