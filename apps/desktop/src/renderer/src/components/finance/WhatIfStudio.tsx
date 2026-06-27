import type { FinanceScenario } from '@flexcrew/core/types/finance.js';
import { scenarioFieldLabels, useScenarioEditor } from '../../hooks/useScenarioEditor.js';
import type { FinanceDraftEdits } from '../../hooks/useFinanceWorkspace.js';
import { financeButton, financeCard, financeInput, formatFinanceMoney } from './styles.js';

interface WhatIfStudioProps {
  scenarios: FinanceScenario[];
  currency: string;
  baselineIncome: number;
  baselineExpenses: number;
  disabled: boolean;
  edits: Pick<FinanceDraftEdits, 'upsertScenario' | 'removeScenario'>;
}

const fields = Object.keys(scenarioFieldLabels) as Array<keyof typeof scenarioFieldLabels>;

export function WhatIfStudio({ scenarios, currency, baselineIncome, baselineExpenses, disabled, edits }: WhatIfStudioProps) {
  const editor = useScenarioEditor(scenarios, baselineIncome, baselineExpenses, edits);
  const money = (value: number) => formatFinanceMoney(currency, value);
  return <section className={financeCard}>
    <h2 className="m-0 text-lg font-semibold">What-if Studio</h2>
    <p className="text-sm text-zinc-400">Compare hiring costs, cash-in assumptions, and one-time purchases in {currency}. Baseline fields initially use the selected month, which may be incomplete. Pricing changes do not guarantee the same change in cash receipts.</p>
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); editor.submit(); }}>
      <label className="block text-sm space-y-2"><span>Scenario name</span><input className={financeInput} value={editor.draft.name} disabled={disabled} maxLength={120} onChange={(event) => editor.setField('name', event.target.value)} /></label>
      <div className="grid sm:grid-cols-2 gap-3">{fields.map((field) => <label className="text-sm space-y-2" key={field}><span className="block">{scenarioFieldLabels[field]}</span><input className={financeInput} inputMode="decimal" value={editor.draft[field]} disabled={disabled} onChange={(event) => editor.setField(field, event.target.value)} placeholder="0.00" /></label>)}</div>
      <div className="flex flex-wrap gap-2">
        <button className={financeButton} disabled={disabled || !editor.canAdd}>{editor.editingId ? 'Update scenario' : 'Add scenario'}</button>
        {editor.editingId && <button type="button" className={financeButton} disabled={disabled} onClick={editor.cancelEdit}>Cancel edit</button>}
      </div>
    </form>
    {editor.error && <p role="alert" className="text-sm text-amber-300">{editor.error}</p>}
    <p className="text-xs text-zinc-400">Monthly cash in = baseline × (1 + change / 100), rounded to cents. Monthly cash out = baseline + extra costs. Runway = (starting cash − one-time cost) ÷ monthly burn. Assumes constant monthly flows.</p>
    <div className="overflow-auto"><table className="w-full text-sm text-left"><thead className="text-zinc-400"><tr>{['Scenario', 'Cash in / month', 'Cash out / month', 'Cash after upfront cost', 'Runway', ''].map((value) => <th className="p-2" key={value}>{value}</th>)}</tr></thead><tbody>{editor.rows.map(({ scenario, result }) => (
      <tr key={scenario.id} className="border-t border-white/5"><td className="p-2">{scenario.name}</td><td className="p-2">{money(result.income)}</td><td className="p-2">{money(result.expenses)}</td><td className="p-2">{money(result.availableCash)}{result.upfrontShortfall > 0 && <span className="block text-amber-300">Shortfall: {money(result.upfrontShortfall)}</span>}</td><td className="p-2">{result.runwayMonths === null ? 'No depletion at this rate' : `${result.runwayMonths.toFixed(1)} months`}</td><td className="p-2"><div className="flex gap-2"><button className={financeButton} disabled={disabled} onClick={() => editor.edit(scenario)}>Edit</button><button className={financeButton} disabled={disabled} onClick={() => editor.remove(scenario.id)}>Remove</button></div></td></tr>
    ))}</tbody></table></div>
    {!scenarios.length && <p className="text-sm text-zinc-400">Add a base case, then a hiring or growth case to compare them. Save the workspace to retain scenarios.</p>}
  </section>;
}
