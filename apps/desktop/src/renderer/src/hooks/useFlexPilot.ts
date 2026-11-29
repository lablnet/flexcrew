import { useCallback, useEffect, useReducer, useState } from 'react';
import type { PilotHostEvent } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { EMPTY_FORM, EMPTY_PANEL, formProblem, reduceFlexPilot, requestFromForm, updateForm, type FlexPilotForm } from '../lib/flexPilot.js';

/**
 * Flex Pilot in the window: the run the host reports, the form for the next
 * one, and the actions. It listens all the time, not only while the dialog
 * is open, so a question from a running task is never missed: `onAttention`
 * opens the dialog when one arrives.
 */
export function useFlexPilot(onAttention: () => void) {
  const [panel, dispatch] = useReducer(reduceFlexPilot, EMPTY_PANEL);
  const [form, setForm] = useState<FlexPilotForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.agentApi.flexPilotState().then((view) => { if (view) dispatch({ type: 'state', view }); }).catch(() => undefined);
    return window.agentApi.onFlexPilotEvent((event: PilotHostEvent) => {
      dispatch(event);
      if (event.type === 'confirm') onAttention();
    });
  }, [onAttention]);

  const change = useCallback((next: Partial<FlexPilotForm>) => setForm((current) => updateForm(current, next)), []);

  const start = useCallback(async () => {
    const problem = formProblem(form);
    if (problem) return setError(problem);
    setError(null);
    try {
      const result = await window.agentApi.flexPilotStart(requestFromForm(form));
      if (!result.started) setError(result.reason);
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not start.'));
    }
  }, [form]);

  const stop = useCallback(async () => {
    try {
      await window.agentApi.flexPilotStop();
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not stop.'));
    }
  }, []);

  const answer = useCallback(async (id: string, approved: boolean) => {
    try {
      const outcome = await window.agentApi.flexPilotAnswer(id, approved);
      if (outcome === 'stale') setError('That question no longer applies; the task moved on.');
    } catch (e) {
      setError(ipcErrorMessage(e, 'The answer did not reach Flex Pilot.'));
    }
  }, []);

  return { panel, form, change, problem: formProblem(form), error, start, stop, answer };
}

export type FlexPilotController = ReturnType<typeof useFlexPilot>;
