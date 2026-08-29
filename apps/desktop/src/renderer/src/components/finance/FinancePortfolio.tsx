import { Activity, Building2, Pencil, Plus, RefreshCw, Settings2, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '@flexcrew/ui';
import { FINANCE_CURRENCIES } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceHolding } from '@flexcrew/core/types/finance.js';
import { useHoldingEditor, type HoldingEdits } from '../../hooks/useHoldingEditor.js';
import { usePortfolioValuation } from '../../hooks/usePortfolioValuation.js';
import { needsMarketSettings, riskSummary, summaryTiles, type GainTone } from '../../lib/financePortfolioView.js';
import { financeButton, financeCard, financeInput, financePrimaryButton } from './styles.js';
import { PortfolioRiskPanel } from './PortfolioRiskPanel.js';
import { HoldingsImportPanel } from './HoldingsImportPanel.js';
import { CompanyDetails } from './CompanyDetails.js';
import { useCompanyDetails } from '../../hooks/useCompanyDetails.js';

const toneClass: Record<GainTone, string> = { up: 'text-emerald-300', down: 'text-rose-300', flat: 'text-zinc-300' };

interface FinancePortfolioProps {
  holdings: FinanceHolding[];
  /** Workspace currency: totals are converted into it. */
  currency: string;
  /** True while the Portfolio tab is on screen; prices load only then. */
  visible: boolean;
  disabled?: boolean;
  /** Draft edit actions from useFinanceWorkspace; omitted for a read-only view. */
  edits?: HoldingEdits;
}

/** Holdings valued at the latest prices. State, IPC and formatting live in hooks and lib. */
export function FinancePortfolio({ holdings, currency, visible, disabled = false, edits }: FinancePortfolioProps) {
  const market = usePortfolioValuation(holdings, currency, visible);
  const editor = useHoldingEditor(edits);
  const company = useCompanyDetails();
  const { editing, form, formError } = editor;
  const { summary } = market;

  return (
    <>
      <section className={financeCard} aria-label="Portfolio value">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold m-0">Portfolio</h2>
          <button type="button" className={financeButton} disabled={!holdings.length || market.loading} onClick={() => void market.refresh()}>
            <RefreshCw size={13} className={market.loading ? 'animate-spin' : ''} />
            {market.loading ? 'Updating prices…' : 'Refresh prices'}
          </button>
        </div>
        {!holdings.length && <p className="text-sm text-zinc-400 m-0">Add the stocks, funds or other investments you hold to see what they are worth today in {currency}.</p>}
        {market.failure && (
          <div role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200 space-y-2">
            <p className="m-0">{market.failure.message}</p>
            {needsMarketSettings(market.failure.code) && (
              <button type="button" className={financeButton} onClick={market.openMarketSettings}><Settings2 size={13} />Open market data settings</button>
            )}
          </div>
        )}
        {summary && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {summaryTiles(summary).map((tile) => (
                <div key={tile.label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 min-w-0">
                  <p className="m-0 text-[10px] text-zinc-500">{tile.label}</p>
                  <p className={`mt-2 mb-0 break-words text-xs font-medium ${toneClass[tile.tone]}`}>{tile.value}</p>
                </div>
              ))}
            </div>
            <p className="m-0 text-xs text-zinc-400">{summary.coverage} · {summary.source}</p>
            {market.notes.map((note) => <p key={note} className="m-0 text-xs text-zinc-500">{note}</p>)}
          </>
        )}
      </section>

      <section className={financeCard} aria-label="Holdings">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold m-0">Holdings</h2>
          {edits && (
            <button type="button" disabled={disabled} onClick={() => (editing === 'new' ? editor.close() : editor.open('new'))} className={`${financeButton} ${editing === 'new' ? 'bg-indigo-500/20 text-indigo-200' : ''}`}>
              <Plus size={13} />Add holding
            </button>
          )}
        </div>

        <HoldingsImportPanel disabled={disabled} edits={edits} />

        {editing !== null && (
          <form aria-label={editing === 'new' ? 'New holding' : 'Edit holding'} onSubmit={(event) => { event.preventDefault(); editor.submit(); }} className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-300 uppercase tracking-wider">{editing === 'new' ? 'New holding' : 'Edit holding'}</span>
              <button type="button" aria-label="Close holding form" onClick={editor.close} className="text-zinc-400 hover:text-white p-1"><X size={14} /></button>
            </div>
            {formError && <p role="alert" className="text-xs text-rose-300 m-0">{formError}</p>}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-zinc-400">Symbol</span>
                <input type="text" className={financeInput} placeholder="e.g. AAPL" maxLength={20} value={form.symbol} disabled={disabled} onChange={(e) => editor.setField('symbol', e.target.value)} required />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Quantity</span>
                <input inputMode="decimal" className={financeInput} placeholder="e.g. 10 or 0.5" value={form.quantity} disabled={disabled} onChange={(e) => editor.setField('quantity', e.target.value)} required />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Trades in</span>
                <select className={financeInput} value={form.currency} disabled={disabled} onChange={(e) => editor.setField('currency', e.target.value)} required>
                  <option value="" disabled>Choose…</option>
                  {FINANCE_CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Total paid (optional)</span>
                <input inputMode="decimal" className={financeInput} placeholder="0.00" value={form.costBasis} disabled={disabled} onChange={(e) => editor.setField('costBasis', e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Name (optional)</span>
                <input type="text" className={financeInput} placeholder="e.g. Apple" maxLength={120} value={form.name} disabled={disabled} onChange={(e) => editor.setField('name', e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Bought on (optional)</span>
                <input type="date" className={financeInput} value={form.acquiredOn} disabled={disabled} onChange={(e) => editor.setField('acquiredOn', e.target.value)} />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={editor.close} className={financeButton}>Cancel</button>
              <button type="submit" disabled={disabled} className={financePrimaryButton}>{editing === 'new' ? 'Save to draft' : 'Update draft'}</button>
            </div>
          </form>
        )}

        {editor.rowError && <p role="alert" className="text-xs text-amber-300">{editor.rowError}</p>}
        <ConfirmDialog
          open={!!editor.pendingRemove}
          destructive
          title="Remove this holding?"
          description={editor.pendingRemove && `${editor.pendingRemove.symbol} (${editor.pendingRemove.quantity} units) will be removed from your draft. It is only permanent after you save the workspace.`}
          confirmLabel="Remove holding"
          onConfirm={editor.confirmRemove}
          onCancel={editor.cancelRemove}
        />

        {!!holdings.length && (
          <ul className="m-0 list-none space-y-2 p-0">
            {holdings.map((holding) => {
              const line = market.lineView(holding);
              const risk = market.risk[holding.symbol];
              return (
                <li key={holding.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-medium text-zinc-100">{line.title}{line.name && <span className="ml-2 text-xs font-normal text-zinc-400">{line.name}</span>}</p>
                      <p className="m-0 mt-1 text-zinc-400">{line.detail}</p>
                    </div>
                    <div className="text-right">
                      <p className="m-0 text-sm font-medium text-zinc-100">{line.value}</p>
                      {line.gain && <p className={`m-0 mt-1 ${toneClass[line.gain.tone]}`}>{line.gain.text}</p>}
                      {line.weight && <p className="m-0 mt-1 text-zinc-500">{line.weight}</p>}
                    </div>
                  </div>
                  {line.fx && <p className="m-0 text-zinc-500">{line.fx}</p>}
                  {line.issue && <p className="m-0 text-amber-300">{line.issue}</p>}
                  {risk && !risk.loading && 'metrics' in risk && <ul className="m-0 list-none space-y-0.5 p-0 text-zinc-400">{riskSummary(risk.metrics).map((text) => <li key={text}>{text}</li>)}</ul>}
                  {risk && !risk.loading && 'error' in risk && <p className="m-0 text-amber-300">{risk.error}</p>}
                  {company.details[holding.symbol] && <CompanyDetails state={company.details[holding.symbol]} />}
                  <div className="flex flex-wrap gap-1">
                    <button type="button" disabled={risk?.loading} onClick={() => void market.loadRisk(holding.symbol)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-zinc-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><Activity size={12} />{risk?.loading ? 'Loading history…' : 'Show risk'}</button>
                    <button type="button" aria-expanded={!!company.details[holding.symbol]} onClick={() => void company.toggle(holding.symbol)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-zinc-400 hover:bg-white/5 hover:text-white"><Building2 size={12} />Company details</button>
                    {edits && <button type="button" aria-label={`Edit ${holding.symbol}`} title="Edit" disabled={disabled} onClick={() => editor.open(holding)} className="rounded p-1 text-zinc-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><Pencil size={13} /></button>}
                    {edits && <button type="button" aria-label={`Remove ${holding.symbol}`} title="Remove" disabled={disabled} onClick={() => editor.requestRemove(holding)} className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"><Trash2 size={13} /></button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="m-0 text-xs text-zinc-500">Prices come from the provider you choose in Settings and may be end-of-day. Risk figures describe past prices and are not a forecast or investment advice.</p>
      </section>

      {!!holdings.length && <PortfolioRiskPanel holdings={holdings} currency={currency} onOpenSettings={market.openMarketSettings} />}
    </>
  );
}
