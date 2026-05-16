import { useState } from 'react';
import type { FinanceScenario } from '@flexcrew/core/types/finance.js';
import { parseCashAmount } from '@flexcrew/core/services/finance/analysis.js';
import { evaluateScenario } from '@flexcrew/core/services/finance/planning.js';
import { financeButton, financeCard, financeInput, formatFinanceMoney } from './styles.js';

export function WhatIfStudio({ scenarios, currency, baselineIncome, baselineExpenses, disabled, onChange }: { scenarios: FinanceScenario[]; currency: string; baselineIncome: number; baselineExpenses: number; disabled: boolean; onChange: (scenarios: FinanceScenario[]) => void }) {
  const [name, setName] = useState('Base case');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fields, setFields] = useState({ startingCash: '', monthlyIncome: (baselineIncome / 100).toFixed(2), monthlyExpenses: (baselineExpenses / 100).toFixed(2), additionalMonthlyCost: '0', incomeChangePercent: '0', oneTimeCost: '0' });
  const [error, setError] = useState('');
  const labels = { startingCash: 'Starting cash', monthlyIncome: 'Baseline monthly cash in', monthlyExpenses: 'Baseline monthly cash out', additionalMonthlyCost: 'Extra monthly cost (e.g. hires)', incomeChangePercent: 'Cash-in change (%)', oneTimeCost: 'One-time cost' };
  return <section className={financeCard}>
    <h2 className="m-0 text-lg font-semibold">What-if Studio</h2>
    <p className="text-sm text-zinc-400">Compare hiring costs, cash-in assumptions, and one-time purchases in {currency}. Baseline fields initially use the selected month, which may be incomplete. Pricing changes do not guarantee the same change in cash receipts.</p>
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      try {
        if (!name.trim()) throw new Error('Name the scenario.');
        if (!/^-?\d+(\.\d+)?$/.test(fields.incomeChangePercent)) throw new Error('Enter an income change percentage.');
        const next: FinanceScenario = { id: editingId ?? crypto.randomUUID(), name: name.trim(), startingCash: parseCashAmount(fields.startingCash), monthlyIncome: parseCashAmount(fields.monthlyIncome), monthlyExpenses: parseCashAmount(fields.monthlyExpenses), additionalMonthlyCost: parseCashAmount(fields.additionalMonthlyCost), oneTimeCost: parseCashAmount(fields.oneTimeCost), incomeChangePercent: Number(fields.incomeChangePercent) };
        evaluateScenario(next);
        onChange([...scenarios.filter((scenario) => scenario.id !== next.id), next]);
        setError(''); setEditingId(null); setName('New scenario');
      } catch (failure) { setError((failure as Error).message); }
    }}>
      <label className="block text-sm space-y-2"><span>Scenario name</span><input className={financeInput} value={name} disabled={disabled} maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
      <div className="grid sm:grid-cols-2 gap-3">{(Object.keys(labels) as Array<keyof typeof labels>).map((field) => <label className="text-sm space-y-2" key={field}><span className="block">{labels[field]}</span><input className={financeInput} inputMode="decimal" value={fields[field]} disabled={disabled} onChange={(event) => setFields({ ...fields, [field]: event.target.value })} placeholder="0.00" /></label>)}</div>
      <button className={financeButton} disabled={disabled || (!editingId && scenarios.length >= 50)}>{editingId ? 'Update scenario' : 'Add scenario'}</button>
    </form>
    {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
    <p className="text-xs text-zinc-400">Monthly cash in = baseline × (1 + change / 100), rounded to cents. Monthly cash out = baseline + extra costs. Runway = (starting cash − one-time cost) ÷ monthly burn. Assumes constant monthly flows.</p>
    <div className="overflow-auto"><table className="w-full text-sm text-left"><thead className="text-zinc-400"><tr>{['Scenario', 'Cash in / month', 'Cash out / month', 'Cash after upfront cost', 'Runway', ''].map((value) => <th className="p-2" key={value}>{value}</th>)}</tr></thead><tbody>{scenarios.map((scenario) => {
      const result = evaluateScenario(scenario);
      return <tr key={scenario.id} className="border-t border-white/5"><td className="p-2">{scenario.name}</td><td className="p-2">{formatFinanceMoney(currency, result.income)}</td><td className="p-2">{formatFinanceMoney(currency, result.expenses)}</td><td className="p-2">{formatFinanceMoney(currency, result.availableCash)}{result.upfrontShortfall > 0 && <span className="block text-amber-300">Shortfall: {formatFinanceMoney(currency, result.upfrontShortfall)}</span>}</td><td className="p-2">{result.runwayMonths === null ? 'No depletion at this rate' : `${result.runwayMonths.toFixed(1)} months`}</td><td className="p-2"><div className="flex gap-2"><button className={financeButton} disabled={disabled} onClick={() => { setEditingId(scenario.id); setName(scenario.name); setFields({ startingCash: (scenario.startingCash / 100).toFixed(2), monthlyIncome: (scenario.monthlyIncome / 100).toFixed(2), monthlyExpenses: (scenario.monthlyExpenses / 100).toFixed(2), additionalMonthlyCost: (scenario.additionalMonthlyCost / 100).toFixed(2), incomeChangePercent: String(scenario.incomeChangePercent), oneTimeCost: (scenario.oneTimeCost / 100).toFixed(2) }); }}>Edit</button><button className={financeButton} disabled={disabled} onClick={() => onChange(scenarios.filter((value) => value.id !== scenario.id))}>Remove</button></div></td></tr>;
    })}</tbody></table></div>
    {!scenarios.length && <p className="text-sm text-zinc-400">Add a base case, then a hiring or growth case to compare them. Save the workspace to retain scenarios.</p>}
  </section>;
}
