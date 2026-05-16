import { summarizeCash, type CashRecord } from '@flexcrew/core/services/finance/analysis.js';
import { compareBudgets } from '@flexcrew/core/services/finance/planning.js';
import { financeCard, formatFinanceMoney } from './styles.js';

/** Charts retain numeric labels and a text equivalent for keyboard and screen-reader users. */
export function CashPulse({ records, month, currency }: { records: CashRecord[]; month: string; currency: string }) {
  const months = summarizeCash(records).slice(-12);
  const maximum = Math.max(1, ...months.flatMap((value) => [value.income, value.expenses]));
  const spending = compareBudgets(records, [], month).sort((a, b) => b.actual - a.actual);
  const total = spending.reduce((sum, value) => sum + value.actual, 0);
  const money = (value: number) => formatFinanceMoney(currency, value);
  return <section className={financeCard}>
    <h2 className="m-0 text-lg font-semibold">Cash Pulse</h2>
    <p className="text-xs text-zinc-400">Last 12 observed months · blue: cash in · gray: cash out. Missing months are not assumed to be zero.</p>
    <div className="overflow-x-auto"><div className="flex items-end gap-5 min-w-max py-3" role="img" aria-label={months.map((value) => `${value.month}: cash in ${money(value.income)}, cash out ${money(value.expenses)}`).join('; ')}>
      {months.map((value) => <div key={value.month} className="w-24 text-center text-xs space-y-2">
        <div className="h-40 flex items-end justify-center gap-2" aria-hidden="true"><div className="w-7 rounded-t bg-indigo-400" style={{ height: `${value.income / maximum * 100}%` }} /><div className="w-7 rounded-t bg-zinc-500" style={{ height: `${value.expenses / maximum * 100}%` }} /></div>
        <div className="text-zinc-300">{value.month}</div><div className="text-indigo-300">{money(value.income)}</div><div className="text-zinc-400">{money(value.expenses)}</div>
      </div>)}
    </div></div>
    <h3 className="text-sm font-medium">Spending breakdown · {month}</h3>
    {spending.length === 0 ? <p className="text-sm text-zinc-400">No expenses in this month.</p> : spending.map((value) => <div key={value.category} className="space-y-1"><div className="flex justify-between gap-3 text-sm"><span>{value.category}</span><span>{money(value.actual)} · {total ? (value.actual / total * 100).toFixed(1) : '0'}%</span></div><div className="h-2 rounded bg-white/5"><div className="h-2 rounded bg-indigo-400/70" style={{ width: `${total ? value.actual / total * 100 : 0}%` }} /></div></div>)}
  </section>;
}
