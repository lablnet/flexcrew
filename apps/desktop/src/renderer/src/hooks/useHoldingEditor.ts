import { useState } from 'react';
import { draftFromHolding, emptyHoldingDraft, holdingFromDraft, type FinanceHoldingDraft } from '@flexcrew/core/services/finance/forms.js';
import type { FinanceHolding } from '@flexcrew/core/types/finance.js';
import type { FinanceDraftEdits } from './useFinanceWorkspace.js';

/** The holding actions of the workspace draft; each throws a readable validation error. */
export type HoldingEdits = Pick<FinanceDraftEdits, 'addHolding' | 'updateHolding' | 'removeHolding' | 'importHoldings'>;

/**
 * Form state and actions for adding, correcting and removing Portfolio-tab holdings.
 * Parsing and validation come from the core edit service so the view stays presentational.
 */
export function useHoldingEditor(edits?: HoldingEdits) {
  // null: form closed · 'new': adding · string: editing that holding id.
  const [editing, setEditing] = useState<'new' | string | null>(null);
  const [form, setForm] = useState<FinanceHoldingDraft>(() => emptyHoldingDraft());
  const [formError, setFormError] = useState('');
  const [rowError, setRowError] = useState('');
  // The holding the user asked to remove; nothing is removed until they confirm.
  const [pendingRemove, setPendingRemove] = useState<FinanceHolding | null>(null);

  const open = (target: 'new' | FinanceHolding) => {
    setForm(target === 'new' ? emptyHoldingDraft() : draftFromHolding(target));
    setEditing(target === 'new' ? 'new' : target.id);
    setFormError('');
    setRowError('');
  };
  const close = () => {
    setEditing(null);
    setFormError('');
  };
  const setField = <K extends keyof FinanceHoldingDraft>(field: K, value: FinanceHoldingDraft[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const submit = () => {
    try {
      const input = holdingFromDraft(form);
      if (editing === 'new') edits?.addHolding(input);
      else if (editing) edits?.updateHolding(editing, input);
      close();
    } catch (failure) {
      setFormError((failure as Error).message);
    }
  };

  const requestRemove = (holding: FinanceHolding) => {
    setRowError('');
    setPendingRemove(holding);
  };
  const cancelRemove = () => setPendingRemove(null);

  const confirmRemove = () => {
    if (!pendingRemove) return;
    try {
      edits?.removeHolding(pendingRemove.id);
      if (editing === pendingRemove.id) close();
    } catch (failure) {
      setRowError((failure as Error).message);
    }
    setPendingRemove(null);
  };

  return { editing, form, formError, rowError, canEdit: !!edits, pendingRemove, open, close, setField, submit, requestRemove, cancelRemove, confirmRemove };
}
