import { Link2, X } from 'lucide-react';
import type { FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import { summarizeCash } from '@flexcrew/core/services/finance/analysis.js';
import { formatCsv } from '@flexcrew/core/utils/csv.js';
import type { FinancePanelTab } from '../../lib/financePresentation.js';
import { CashPulse } from './CashPulse.js';
import { BudgetGuard } from './BudgetGuard.js';
import { WhatIfStudio } from './WhatIfStudio.js';
import { FinanceRecords } from './FinanceRecords.js';
import { RunwayScenario } from './RunwayScenario.js';
import { downloadCsv } from '../../lib/download.js';
import { financeButton, financeCard, financeInput, formatFinanceMoney } from './styles.js';

const tabs: Array<{ id: FinancePanelTab; label: string }> = [
  { id: 'pulse', label: 'Cash Pulse' }, { id: 'budgets', label: 'Budgets' },
  { id: 'scenarios', label: 'Scenarios' }, { id: 'records', label: 'Records' },
  { id: 'workspace', label: 'Workspace' },
];

interface FinanceContextPanelProps {
  workspace: FinanceWorkspaceInput | null;
  month: string;
  tab: FinancePanelTab;
  disabled: boolean;
  dirty: boolean;
  followAgent: boolean;
  sourceRows: number[];
  className: string;
  onTab: (tab: FinancePanelTab) => void;
  onMonth: (month: string) => void;
  onFollowAgent: () => void;
  onUpdate: (patch: Partial<FinanceWorkspaceInput>) => void;
  onClose: () => void;
  onDiscard: () => void;
}

/** Supporting evidence stays beside the conversation with independent scrolling. */
export function FinanceContextPanel(props: FinanceContextPanelProps) {
  const { workspace, month, tab } = props;
  const months = summarizeCash(workspace?.data.records ?? []);
  const selected = months.find((value) => value.month === month);
  const currency = workspace?.data.currency ?? 'USD';
  const money = (value: number) => formatFinanceMoney(currency, value);
  return (
    <aside aria-label="Finance evidence" className={props.className}>
      <header className="shrink-0 border-b border-white/[0.06] px-4 py-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-sm font-medium text-zinc-200">Evidence & plans</h2>
          <div className="flex items-center gap-2">
            <button type="button" aria-pressed={props.followAgent} onClick={props.onFollowAgent} title="Switch evidence tabs when the agent uses a Finance tool" className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] ${props.followAgent ? 'bg-indigo-500/10 text-indigo-300' : 'text-zinc-500 hover:text-white'}`}><Link2 size={12} />Follow agent</button>
            <button type="button" onClick={props.onClose} aria-label="Close Finance evidence" className="p-1 text-zinc-400 hover:text-white"><X size={16} /></button>
          </div>
        </div>
        <div role="tablist" aria-label="Finance evidence views" className="flex gap-1 overflow-x-auto">
          {tabs.map((entry) => <button type="button" key={entry.id} role="tab" id={`finance-tab-${entry.id}`} aria-selected={tab === entry.id} aria-controls={`finance-panel-${entry.id}`} onClick={() => props.onTab(entry.id)} className={`shrink-0 rounded-lg px-2.5 py-2 text-[11px] font-medium transition ${tab === entry.id ? 'bg-indigo-500/15 text-indigo-300' : 'text-zinc-500 hover:bg-white/5 hover:text-zinc-200'}`}>{entry.label}</button>)}
        </div>
        {workspace && tab !== 'workspace' && <label className="flex items-center gap-3 text-xs text-zinc-400"><span className="shrink-0">Analysis month</span><input type="month" aria-label="Analysis month" className={`${financeInput} min-w-0`} value={month} onChange={(event) => props.onMonth(event.target.value)} /></label>}
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {workspace ? <>
          <div hidden={tab !== 'pulse'} role="tabpanel" id="finance-panel-pulse" aria-labelledby="finance-tab-pulse" className="space-y-4">
            {!selected && <p className="text-xs text-amber-300">No imported rows for {month}. Missing months are not assumed to be complete.</p>}
            <div className="grid grid-cols-3 gap-2">{[['Cash in', selected?.income ?? 0], ['Cash out', selected?.expenses ?? 0], ['Net movement', selected?.net ?? 0]].map(([label, value]) => <div key={label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 min-w-0"><p className="m-0 text-[10px] text-zinc-500">{label}</p><p className="mt-2 mb-0 break-words text-xs font-medium text-zinc-100">{money(value as number)}</p></div>)}</div>
            <CashPulse records={workspace.data.records} month={month} currency={currency} />
            <section className={financeCard}>
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="m-0 text-sm font-medium">Monthly cash flow</h3><button type="button" className={financeButton} onClick={() => downloadCsv('finance-monthly-summary.csv', formatCsv(['month', 'income', 'expenses', 'net', 'currency'], months.map((value) => [value.month, (value.income / 100).toFixed(2), (value.expenses / 100).toFixed(2), (value.net / 100).toFixed(2), currency])))}>Export summary</button></div>
              <div className="overflow-auto"><table className="w-full text-xs text-left"><thead className="text-zinc-500"><tr>{['Month', 'Cash in', 'Cash out', 'Net'].map((label) => <th className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>{months.map((value) => <tr className="border-t border-white/5" key={value.month}><td className="p-2 whitespace-nowrap">{value.month}</td><td className="p-2 whitespace-nowrap">{money(value.income)}</td><td className="p-2 whitespace-nowrap">{money(value.expenses)}</td><td className="p-2 whitespace-nowrap">{money(value.net)}</td></tr>)}</tbody></table></div>
            </section>
          </div>
          <div hidden={tab !== 'budgets'} role="tabpanel" id="finance-panel-budgets" aria-labelledby="finance-tab-budgets">
            <BudgetGuard key={`budgets:${workspace.id ?? workspace.source}:${month}`} records={workspace.data.records} budgets={workspace.budgets} month={month} currency={currency} disabled={props.disabled} onChange={(budgets) => props.onUpdate({ budgets })} />
          </div>
          <div hidden={tab !== 'scenarios'} role="tabpanel" id="finance-panel-scenarios" aria-labelledby="finance-tab-scenarios">
            <WhatIfStudio key={`scenarios:${workspace.id ?? workspace.source}:${month}`} scenarios={workspace.scenarios} currency={currency} baselineIncome={selected?.income ?? 0} baselineExpenses={selected?.expenses ?? 0} disabled={props.disabled} onChange={(scenarios) => props.onUpdate({ scenarios })} />
          </div>
          <div hidden={tab !== 'records'} role="tabpanel" id="finance-panel-records" aria-labelledby="finance-tab-records" className="space-y-4">
            <FinanceRecords
              key={`records:${workspace.id ?? workspace.source}:${month}:${props.sourceRows[0] ?? ''}`}
              data={workspace.data}
              month={month}
              source={workspace.source}
              highlightedRows={props.sourceRows}
              disabled={props.disabled}
              onAddRecord={(record) => {
                props.onUpdate({
                  data: {
                    ...workspace.data,
                    records: [...workspace.data.records, record],
                  },
                });
              }}
            />
          </div>
          <div hidden={tab !== 'workspace'} role="tabpanel" id="finance-panel-workspace" aria-labelledby="finance-tab-workspace" className="space-y-4">
            <section className={financeCard}>
              <h3 className="m-0 text-sm font-medium">Workspace details</h3>
              <label className="block text-sm space-y-2"><span>Workspace name</span><input className={financeInput} maxLength={120} value={workspace.name} disabled={props.disabled} onChange={(event) => props.onUpdate({ name: event.target.value })} /></label>
              <dl className="text-xs space-y-3 text-zinc-400"><div><dt className="text-zinc-500">Source</dt><dd className="ml-0 mt-1 break-words">{workspace.source}</dd></div><div><dt className="text-zinc-500">Transactions</dt><dd className="ml-0 mt-1">{workspace.data.records.length} · {currency}</dd></div><div><dt className="text-zinc-500">Saved data</dt><dd className="ml-0 mt-1">{workspace.id ? `Revision ${workspace.revision}` : 'New workspace draft'}{props.dirty ? ' · unsaved changes' : ''}</dd></div></dl>
              {props.dirty && <button type="button" className={financeButton} disabled={props.disabled} onClick={props.onDiscard}>Discard draft</button>}
            </section>
            {!!workspace.data.duplicateRows.length && <p className="text-xs leading-relaxed text-amber-300">Possible duplicate source rows: {workspace.data.duplicateRows.slice(0, 20).join(', ')}{workspace.data.duplicateRows.length > 20 ? '…' : ''}. All remain included.</p>}
            <p className="text-xs leading-relaxed text-zinc-500">Saved imports, budgets, and scenarios are retained after restarting. An import starts a new workspace. Save changes before asking the agent.</p>
          </div>
        </> : <div className="space-y-4">
          {tab === 'scenarios' ? <RunwayScenario currency="USD" /> : <div className="rounded-xl border border-dashed border-white/10 px-5 py-10 text-center"><h3 className="text-sm font-medium text-zinc-300">Your evidence appears here</h3><p className="text-xs leading-relaxed text-zinc-500">Import data or explore a sample business. Charts, category budgets, scenarios, and source records will stay beside the conversation.</p></div>}
        </div>}
      </div>
    </aside>
  );
}
