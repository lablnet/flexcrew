import { useState } from 'react';
import type { CashRecord } from '@flexcrew/core/services/finance/analysis.js';
import { draftFromTransaction, transactionFromDraft, type FinanceTransactionDraft } from '@flexcrew/core/services/finance/forms.js';
import type { FinanceDraftEdits } from './useFinanceWorkspace.js';

/** The transaction actions of the workspace draft; each throws a readable validation error. */
export type TransactionEdits = Pick<FinanceDraftEdits, 'addTransaction' | 'updateTransaction' | 'deleteTransaction'>;

const emptyDraft = (month: string): FinanceTransactionDraft => ({
  date: month ? `${month}-01` : new Date().toISOString().slice(0, 10),
  description: '', category: '', type: 'expense', amount: '',
});

/**
 * Form state and actions for adding, correcting and deleting Records-tab transactions.
 * Parsing and validation come from the core edit service so the view stays presentational.
 */
export function useTransactionEditor(month: string, edits?: TransactionEdits) {
  // null: form closed · 'new': adding · number: editing that source row.
  const [editing, setEditing] = useState<'new' | number | null>(null);
  const [form, setForm] = useState<FinanceTransactionDraft>(() => emptyDraft(month));
  const [formError, setFormError] = useState('');
  const [rowError, setRowError] = useState('');
  // The row the user asked to delete; nothing is removed until they confirm.
  const [pendingDelete, setPendingDelete] = useState<CashRecord | null>(null);

  const open = (target: 'new' | CashRecord) => {
    setForm(target === 'new' ? emptyDraft(month) : draftFromTransaction(target));
    setEditing(target === 'new' ? 'new' : target.sourceRow);
    setFormError(''); setRowError('');
  };
  const close = () => { setEditing(null); setFormError(''); };
  const setField = <K extends keyof FinanceTransactionDraft>(field: K, value: FinanceTransactionDraft[K]) => setForm((current) => ({ ...current, [field]: value }));

  const submit = () => {
    try {
      const input = transactionFromDraft(form);
      if (editing === 'new') edits?.addTransaction(input);
      else if (typeof editing === 'number') edits?.updateTransaction(editing, input);
      close();
    } catch (failure) { setFormError((failure as Error).message); }
  };

  const requestRemove = (record: CashRecord) => { setRowError(''); setPendingDelete(record); };
  const cancelRemove = () => setPendingDelete(null);

  /** Deletes the confirmed row from the draft; a refusal (e.g. the last row) is shown beside the table. */
  const confirmRemove = () => {
    if (!pendingDelete) return;
    try {
      edits?.deleteTransaction(pendingDelete.sourceRow);
      if (editing === pendingDelete.sourceRow) close();
    } catch (failure) { setRowError((failure as Error).message); }
    setPendingDelete(null);
  };

  return { editing, form, formError, rowError, canEdit: !!edits, pendingDelete, open, close, setField, submit, requestRemove, cancelRemove, confirmRemove };
}
