import { useMemo, useState } from 'react';
import type { CashRecord } from '@flexcrew/core/services/finance/analysis.js';
import { compareBudgets } from '@flexcrew/core/services/finance/planning.js';
import { budgetFromDraft } from '@flexcrew/core/services/finance/forms.js';
import type { FinanceBudget } from '@flexcrew/core/types/finance.js';
import type { FinanceDraftEdits } from './useFinanceWorkspace.js';

/** Budget Guard state: monthly budget-vs-actual rows and a form that edits through edits.ts. */
export function useBudgetEditor(
  records: CashRecord[], budgets: FinanceBudget[], month: string,
  edits: Pick<FinanceDraftEdits, 'setBudget' | 'removeBudget'>,
) {
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const comparisons = useMemo(() => compareBudgets(records, budgets, month), [records, budgets, month]);

  const submit = () => {
    try {
      edits.setBudget(budgetFromDraft(month, category, amount));
      setError(''); setAmount('');
    } catch (failure) { setError((failure as Error).message); }
  };

  const remove = (budgetCategory: string) => {
    try { edits.removeBudget(month, budgetCategory); setError(''); }
    catch (failure) { setError((failure as Error).message); }
  };

  return { comparisons, category, amount, error, setCategory, setAmount, submit, remove };
}
