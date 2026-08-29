import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { CashImport } from '@flexcrew/core/services/finance/analysis.js';
import { useTransactionEditor, type TransactionEdits } from '../../hooks/useTransactionEditor.js';
import { useFinanceRecordsView } from '../../hooks/useFinanceRecordsView.js';
import { ConfirmDialog } from '@flexcrew/ui';
import { financeButton, financePrimaryButton, financeCard, financeInput, formatFinanceMoney } from './styles.js';
import { originalAmountText } from '../../lib/financePresentation.js';

interface FinanceRecordsProps {
  data: CashImport;
  month: string;
  source: string;
  highlightedRows?: number[];
  disabled?: boolean;
  /** Draft edit actions from useFinanceWorkspace; omitted for a read-only view. */
  edits?: TransactionEdits;
}

/** All displayed calculations retain their imported row identities. */
export function FinanceRecords({
  data,
  month,
  source,
  highlightedRows = [],
  disabled = false,
  edits,
}: FinanceRecordsProps) {
  const view = useFinanceRecordsView(data, month, highlightedRows);
  const { records, changes } = view;
  const editor = useTransactionEditor(month, edits);
  const { editing, form, formError, rowError, canEdit } = editor;
  const money = (value: number) => formatFinanceMoney(data.currency, value);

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold m-0">Source records · {month}</h2>
          <div className="flex gap-2">
            <button type="button" className={financeButton} disabled={!records.length} onClick={() => view.exportRecords()}>Export records</button>
            {edits && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => (editing === 'new' ? editor.close() : editor.open('new'))}
                className={`${financeButton} ${editing === 'new' ? 'bg-indigo-500/20 text-indigo-200' : ''}`}
              >
                <Plus size={13} />
                Add transaction
              </button>
            )}
          </div>
        </div>

        {editing !== null && (
          <form aria-label={editing === 'new' ? 'New transaction' : `Edit row ${editing}`} onSubmit={(event) => { event.preventDefault(); editor.submit(); }} className="mt-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-300 uppercase tracking-wider">{editing === 'new' ? 'New transaction' : `Edit row ${editing}`}</span>
              <button type="button" aria-label="Close transaction form" onClick={editor.close} className="text-zinc-400 hover:text-white p-1">
                <X size={14} />
              </button>
            </div>

            {formError && <p role="alert" className="text-xs text-rose-300 m-0">{formError}</p>}

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-zinc-400">Date</span>
                <input type="date" className={financeInput} value={form.date} disabled={disabled} onChange={(e) => editor.setField('date', e.target.value)} required />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Type</span>
                <select className={financeInput} value={form.type} disabled={disabled} onChange={(e) => editor.setField('type', e.target.value === 'income' ? 'income' : 'expense')}>
                  <option value="income">Income (+)</option>
                  <option value="expense">Expense (-)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Category</span>
                <input type="text" className={financeInput} placeholder="e.g. Sales, Software" maxLength={200} value={form.category} disabled={disabled} onChange={(e) => editor.setField('category', e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Amount ({data.currency})</span>
                <input inputMode="decimal" className={financeInput} placeholder="0.00" value={form.amount} disabled={disabled} onChange={(e) => editor.setField('amount', e.target.value)} required />
              </label>
            </div>
            <label className="block text-xs space-y-1">
              <span className="text-zinc-400">Description</span>
              <input type="text" className={financeInput} placeholder="Transaction details / memo" maxLength={2000} value={form.description} disabled={disabled} onChange={(e) => editor.setField('description', e.target.value)} />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={editor.close} className={financeButton}>Cancel</button>
              <button type="submit" disabled={disabled} className={financePrimaryButton}>{editing === 'new' ? 'Save to draft' : 'Update draft'}</button>
            </div>
          </form>
        )}

        {rowError && <p role="alert" className="text-xs text-amber-300">{rowError}</p>}
        <ConfirmDialog
          open={!!editor.pendingDelete}
          destructive
          title="Delete this transaction?"
          description={editor.pendingDelete && `Row ${editor.pendingDelete.sourceRow} — ${editor.pendingDelete.description || editor.pendingDelete.category} (${money(editor.pendingDelete.amount)}) will be removed from your draft. It is only permanent after you save the workspace.`}
          confirmLabel="Delete transaction"
          onConfirm={editor.confirmRemove}
          onCancel={editor.cancelRemove}
        />
        {!!highlightedRows.length && (
          <p className="text-xs text-indigo-300">
            Highlighted rows were inspected by the agent. Change the month to inspect references from other periods.
          </p>
        )}
        <p className="text-xs text-zinc-400">
          {source} · CSV record / spreadsheet row numbers include the header; added rows continue after the last row. Showing {view.firstShown}–{view.lastShown} of {records.length}.
        </p>
        <div className="overflow-auto max-h-80">
          <table className="w-full text-sm text-left">
            <thead className="text-zinc-400">
              <tr>
                {['Row', 'Date', 'Description', 'Category', 'Type', 'Amount', ...(canEdit ? [''] : [])].map((label) => (
                  <th key={label || 'actions'} className="p-2">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.pageRecords.map((record) => (
                <tr
                  key={record.sourceRow}
                  id={`finance-source-${record.sourceRow}`}
                  className={`border-t border-white/5 ${
                    view.isHighlighted(record.sourceRow) ? 'bg-indigo-500/15 text-indigo-200' : ''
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
                  <td className="p-2 whitespace-nowrap font-medium">
                    {money(record.amount)}
                    {record.original && <span className="block text-[11px] font-normal text-zinc-500" title="Converted on import at the published rate for this date">{originalAmountText(record)}</span>}
                  </td>
                  {canEdit && (
                    <td className="p-2">
                      <div className="flex gap-1">
                        {edits && <button type="button" aria-label={`Edit row ${record.sourceRow}`} title="Edit" disabled={disabled} onClick={() => editor.open(record)} className="rounded p-1 text-zinc-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><Pencil size={13} /></button>}
                        {edits && <button type="button" aria-label={`Delete row ${record.sourceRow}`} title="Delete" disabled={disabled} onClick={() => editor.requestRemove(record)} className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"><Trash2 size={13} /></button>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-2">
          <button className={financeButton} disabled={!view.hasPrevious} onClick={view.previousPage}>
            Previous rows
          </button>
          <button className={financeButton} disabled={!view.hasNext} onClick={view.nextPage}>
            Next rows
          </button>
        </div>
      </section>
    </>
  );
}
