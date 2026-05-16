import { useState } from 'react';
import { cashRunway, parseCashAmount } from '@flexcrew/core/services/finance/analysis.js';

/** User-supplied assumptions stay separate from observed transactions. */
export function RunwayScenario({ currency }: { currency: string }) {
  const [balance, setBalance] = useState('');
  const [income, setIncome] = useState('');
  const [expenses, setExpenses] = useState('');
  let result = 'Enter your assumptions to explore cash runway.';
  if (balance && income && expenses) {
    try {
      const months = cashRunway(parseCashAmount(balance), parseCashAmount(income), parseCashAmount(expenses));
      result = months === null ? 'Cash does not deplete under these assumptions.' : `Estimated runway: ${months.toFixed(1)} months.`;
    } catch { result = 'Use non-negative amounts with at most two decimal places.'; }
  }
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
      <h2 className="text-lg font-semibold m-0">Runway Lab</h2>
      <p className="text-sm text-zinc-400">Explore a constant monthly cash-flow scenario in {currency}.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {([
          ['Starting cash', balance, setBalance],
          ['Monthly cash in', income, setIncome],
          ['Monthly cash out', expenses, setExpenses],
        ] as const).map(([label, value, onChange]) => (
          <label key={label} className="text-sm text-zinc-300 space-y-2">
            <span className="block">{label}</span>
            <input inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} placeholder="0.00" className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-white" />
          </label>
        ))}
      </div>
      <p className="text-xs text-zinc-400">Fill in all three fields. Enter 0 when there is no cash in or out; the 0.00 placeholder is not a value.</p>
      <p role="status" className="text-indigo-300 text-sm">{result}</p>
      <p className="text-xs text-zinc-400">Runway = starting cash ÷ (monthly cash out − monthly cash in), when outflows exceed inflows.</p>
      <p className="text-xs text-zinc-500">Assumes unchanged monthly inflows and outflows. Excludes timing, interest, taxes, and one-off events unless you include them in the inputs.</p>
    </section>
  );
}
