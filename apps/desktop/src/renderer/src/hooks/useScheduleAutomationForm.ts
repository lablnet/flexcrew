import { useCallback, useEffect, useMemo, useState } from 'react';
import { EMPTY_AUTOMATION_FORM, automationFormProblem, automationToForm, formToAutomation, updateAutomationForm, type AutomationForm } from '../lib/scheduleAutomation.js';

/**
 * The triggered-run part of the schedule form: loads a schedule's saved options and holds the
 * edits. The host validates and saves them with the schedule.
 */
export function useScheduleAutomationForm(scheduleId: string | undefined) {
  const [form, setForm] = useState<AutomationForm>(EMPTY_AUTOMATION_FORM);

  useEffect(() => {
    let stale = false;
    setForm(EMPTY_AUTOMATION_FORM);
    if (!scheduleId) return;
    void window.agentApi.scheduleAutomation(scheduleId).then(saved => { if (!stale) setForm(automationToForm(saved)); }, () => undefined);
    return () => { stale = true; };
  }, [scheduleId]);

  return {
    form,
    change: useCallback((change: Partial<AutomationForm>) => setForm(current => updateAutomationForm(current, change)), []),
    problem: useMemo(() => automationFormProblem(form), [form]),
    /** What to send with the schedule. */
    value: useMemo(() => formToAutomation(form), [form]),
    reset: useCallback(() => setForm(EMPTY_AUTOMATION_FORM), []),
  };
}

export type ScheduleAutomationFormController = ReturnType<typeof useScheduleAutomationForm>;
