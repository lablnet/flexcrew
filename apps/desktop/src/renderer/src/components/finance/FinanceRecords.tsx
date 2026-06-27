import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { expenseChanges, type CashImport, type CashRecord } from '@flexcrew/core/services/finance/analysis.js';
import { financeButton, financeCard, financeInput, formatFinanceMoney } from './styles.js';

interface FinanceRecordsProps {
  data: CashImport;
  month: string;
  source: string;
  highlightedRows?: number[];
  disabled?: boolean;
  onAddRecord?: (record: CashRecord) => void;
}

/** All displayed calculations retain their imported row identities. */
export function FinanceRecords({
  data,
  month,
  source,
  highlightedRows = [],
  disabled = false,
  onAddRecord,
}: FinanceRecordsProps) {
  const records = data.records.filter((record) => record.date.startsWith(month));
  const firstEvidenceIndex = records.findIndex((record) => highlightedRows.includes(record.sourceRow));
  const [offset, setOffset] = useState(Math.floor(Math.max(0, firstEvidenceIndex) / 100) * 100);
  const [showAddForm, setShowAddForm] = useState(false);
  const [date, setDate] = useState(() => (month ? `${month}-01` : new Date().toISOString().slice(0, 10)));
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('income');
  const [amount, setAmount] = useState('');
  const [formError, setFormError] = useState('');

  const changes = expenseChanges(data.records, month);
  const money = (value: number) => formatFinanceMoney(data.currency, value);
  const pageOffset = Math.min(offset, Math.max(0, Math.floor((records.length - 1) / 100) * 100));

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) { setFormError('Enter a description.'); return; }
    if (!category.trim()) { setFormError('Enter a category.'); return; }
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) { setFormError('Enter a positive amount.'); return; }

    const maxRow = data.records.reduce((max, r) => Math.max(max, r.sourceRow), 1);
    const minorUnits = Math.round(numAmount * 100);

    const newRecord: CashRecord = {
      sourceRow: maxRow + 1,
      date,
      description: description.trim(),
      category: category.trim(),
      type,
      amount: minorUnits,
    };

    onAddRecord?.(newRecord);
    setDescription('');
    setAmount('');
    setFormError('');
    setShowAddForm(false);
  };

  return (
    <>
      <section className={financeCard}>
        <h2 className="text-lg font-semibold m-0">Explain the change</h2>
        <p className="text-sm text-zinc-400">
          Expense changes from the previous calendar month, grouped by source categories. Missing rows and incomplete months can affect comparisons.
        </p>
        {changes === null ? (
          <p className="text-sm text-zinc-400">Import the previous calendar month to compare spending.</p>
        ) : !changes.length ? (
          <p className="text-sm text-zinc-400">No expenses in either month.</p>
        ) : (
          <ul className="space-y-2 pl-0 list-none">
            {changes.map((value) => (
              <li key={value.category} className="flex flex-wrap justify-between gap-2 text-sm">
                <span>{value.category}</span>
                <span className="text-zinc-400">
                  {money(value.previous)} → {money(value.current)}{' '}
                  <strong className={value.change > 0 ? 'text-amber-300' : 'text-indigo-300'}>
                    ({value.change > 0 ? '+' : ''}{money(value.change)})
                  </strong>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={financeCard}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold m-0">Source records · {month}</h2>
          {onAddRecord && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setShowAddForm(!showAddForm)}
              className={`${financeButton} ${showAddForm ? 'bg-indigo-500/20 text-indigo-200' : ''}`}
            >
              <Plus size={13} />
              Add transaction
            </button>
          )}
        </div>

        {showAddForm && (
          <form onSubmit={handleAddSubmit} className="mt-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-300 uppercase tracking-wider">New Transaction</span>
              <button type="button" onClick={() => setShowAddForm(false)} className="text-zinc-400 hover:text-white p-1">
                <X size={14} />
              </button>
            </div>

            {formError && <p className="text-xs text-rose-300 m-0">{formError}</p>}

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-zinc-400">Date</span>
                <input type="date" className={financeInput} value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Type</span>
                <select className={financeInput} value={type} onChange={(e) => setType(e.target.value as any)}>
                  <option value="income">Income (+)</option>
                  <option value="expense">Expense (-)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Category</span>
                <input type="text" className={financeInput} placeholder="e.g. Sales, Software" value={category} onChange={(e) => setCategory(e.target.value)} required />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Amount ({data.currency})</span>
                <input type="number" step="0.01" min="0.01" className={financeInput} placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </label>
            </div>
            <label className="block text-xs space-y-1">
              <span className="text-zinc-400">Description</span>
              <input type="text" className={financeInput} placeholder="Transaction details / memo" value={description} onChange={(e) => setDescription(e.target.value)} required />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowAddForm(false)} className={financeButton}>Cancel</button>
              <button type="submit" className={`${financeButton} bg-indigo-600 text-brand-on hover:bg-indigo-500 border-transparent`}>Save to draft</button>
            </div>
          </form>
        )}

        {!!highlightedRows.length && (
          <p className="text-xs text-indigo-300">
            Highlighted rows were inspected by the agent. Change the month to inspect references from other periods.
          </p>
        )}
        <p className="text-xs text-zinc-400">
          {source} · CSV record / spreadsheet row numbers include the header. Showing {records.length ? pageOffset + 1 : 0}–{Math.min(records.length, pageOffset + 100)} of {records.length}.
        </p>
        <div className="overflow-auto max-h-80">
          <table className="w-full text-sm text-left">
            <thead className="text-zinc-400">
              <tr>
                {['Row', 'Date', 'Description', 'Category', 'Type', 'Amount'].map((label) => (
                  <th key={label} className="p-2">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {records.slice(pageOffset, pageOffset + 100).map((record) => (
                <tr
                  key={record.sourceRow}
                  id={`finance-source-${record.sourceRow}`}
                  className={`border-t border-white/5 ${
                    highlightedRows.includes(record.sourceRow) ? 'bg-indigo-500/15 text-indigo-200' : ''
                  }`}
                >
                  <td className="p-2">{record.sourceRow}</td>
                  <td className="p-2 whitespace-nowrap">{record.date}</td>
                  <td className="p-2">{record.description}</td>
                  <td className="p-2">{record.category}</td>
                  <td className="p-2 capitalize">
                    <span className={record.type === 'income' ? 'text-emerald-300' : 'text-zinc-300'}>
                      {record.type}
                    </span>
                  </td>
                  <td className="p-2 whitespace-nowrap font-medium">{money(record.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-2">
          <button className={financeButton} disabled={pageOffset === 0} onClick={() => setOffset(Math.max(0, pageOffset - 100))}>
            Previous rows
          </button>
          <button className={financeButton} disabled={pageOffset + 100 >= records.length} onClick={() => setOffset(pageOffset + 100)}>
            Next rows
          </button>
        </div>
      </section>
    </>
  );
}
