import { useMemo, useState } from 'react';
import { evaluateScenario } from '@flexcrew/core/services/finance/planning.js';
import { draftFromScenario, emptyScenarioDraft, scenarioFromDraft, type FinanceScenarioDraft } from '@flexcrew/core/services/finance/forms.js';
import { FINANCE_MAX_SCENARIOS } from '@flexcrew/core/services/finance/edits.js';
import type { FinanceScenario } from '@flexcrew/core/types/finance.js';
import type { FinanceDraftEdits } from './useFinanceWorkspace.js';

/** Labels for the money/percentage fields of the What-if Studio form, in display order. */
export const scenarioFieldLabels: Record<Exclude<keyof FinanceScenarioDraft, 'name'>, string> = {
  startingCash: 'Starting cash',
  monthlyIncome: 'Baseline monthly cash in',
  monthlyExpenses: 'Baseline monthly cash out',
  additionalMonthlyCost: 'Extra monthly cost (e.g. hires)',
  incomeChangePercent: 'Cash-in change (%)',
  oneTimeCost: 'One-time cost',
};

/** What-if Studio state: evaluated scenario rows and an add/edit form that edits through edits.ts. */
export function useScenarioEditor(
  scenarios: FinanceScenario[], baselineIncome: number, baselineExpenses: number,
  edits: Pick<FinanceDraftEdits, 'upsertScenario' | 'removeScenario'>,
) {
  const [draft, setDraft] = useState<FinanceScenarioDraft>(() => emptyScenarioDraft(baselineIncome, baselineExpenses));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const rows = useMemo(() => scenarios.map((scenario) => ({ scenario, result: evaluateScenario(scenario) })), [scenarios]);

  const setField = (field: keyof FinanceScenarioDraft, value: string) => setDraft((current) => ({ ...current, [field]: value }));

  const submit = () => {
    try {
      edits.upsertScenario(scenarioFromDraft(draft, editingId ?? crypto.randomUUID()));
      setError(''); setEditingId(null);
      setDraft((current) => ({ ...current, name: 'New scenario' }));
    } catch (failure) { setError((failure as Error).message); }
  };

  /** Leave edit mode without saving and return the form to a fresh scenario. */
  const cancelEdit = () => {
    setEditingId(null);
    setDraft(emptyScenarioDraft(baselineIncome, baselineExpenses));
    setError('');
  };

  const edit = (scenario: FinanceScenario) => { setEditingId(scenario.id); setDraft(draftFromScenario(scenario)); setError(''); };
  const remove = (id: string) => {
    try { edits.removeScenario(id); if (editingId === id) setEditingId(null); setError(''); }
    catch (failure) { setError((failure as Error).message); }
  };

  return {
    rows, draft, editingId, error, setField, submit, edit, cancelEdit, remove,
    canAdd: editingId !== null || scenarios.length < FINANCE_MAX_SCENARIOS,
  };
}
