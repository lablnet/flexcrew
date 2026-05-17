import { useState } from 'react';
import type { FinanceBudget } from '@flexcrew/core/types/finance.js';
import { parseCashAmount, type CashRecord } from '@flexcrew/core/services/finance/analysis.js';
import { compareBudgets } from '@flexcrew/core/services/finance/planning.js';
import { financeButton, financeCard, financeInput, formatFinanceMoney } from './styles.js';

export function BudgetGuard({ records, budgets, month, currency, disabled, onChange }: { records: CashRecord[]; budgets: FinanceBudget[]; month: string; currency: string; disabled: boolean; onChange: (budgets: FinanceBudget[]) => void }) {
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const comparisons = compareBudgets(records, budgets, month);
  return <section className={financeCard}>
    <h2 className="m-0 text-lg font-semibold">Budget Guard</h2>
    <p className="text-sm text-zinc-400">Category limits for {month} in {currency}. Positive variance means spending exceeds the budget. Save the workspace to retain changes.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      try {
        if (!category.trim()) throw new Error('Enter a category.');
        const value = parseCashAmount(amount);
        onChange([...budgets.filter((budget) => !(budget.month === month && budget.category === category.trim())), { month, category: category.trim(), amount: value }]);
        setError(''); setAmount('');
      } catch (failure) { setError((failure as Error).message); }
    }}>
      <label className="space-y-2 text-sm"><span className="block">Category</span><input className={financeInput} list="finance-budget-categories" value={category} disabled={disabled} maxLength={200} onChange={(event) => setCategory(event.target.value)} placeholder="Payroll" /></label>
      <datalist id="finance-budget-categories">{comparisons.map((value) => <option key={value.category} value={value.category} />)}</datalist>
      <label className="space-y-2 text-sm"><span className="block">Monthly limit</span><input className={financeInput} inputMode="decimal" value={amount} disabled={disabled} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
      <button className={financeButton} disabled={disabled}>Set budget</button>
    </form>
    {error && <p role="alert" className="text-amber-300 text-sm">{error}</p>}
    <div className="overflow-auto"><table className="w-full text-sm text-left"><thead className="text-zinc-400"><tr>{['Category', 'Actual', 'Budget', 'Variance', ''].map((value) => <th className="p-2" key={value}>{value}</th>)}</tr></thead><tbody>{comparisons.map((value) => <tr key={value.category} className="border-t border-white/5"><td className="p-2">{value.category}</td><td className="p-2">{formatFinanceMoney(currency, value.actual)}</td><td className="p-2">{value.budget === null ? 'Unbudgeted' : formatFinanceMoney(currency, value.budget)}</td><td className={`p-2 ${value.variance !== null && value.variance > 0 ? 'text-amber-300' : 'text-indigo-300'}`}>{value.variance === null ? '—' : formatFinanceMoney(currency, value.variance)}</td><td className="p-2">{value.budget !== null && <button className={financeButton} disabled={disabled} onClick={() => onChange(budgets.filter((budget) => !(budget.month === month && budget.category === value.category)))}>Remove</button>}</td></tr>)}</tbody></table></div>
  </section>;
}
