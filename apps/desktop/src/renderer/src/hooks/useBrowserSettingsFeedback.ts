import { useCallback } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useGuardedState } from './useGuardedState.js';

/** Text for a confirmation dialog guarding a destructive browser-settings action. */
export interface BrowserSettingsConfirm {
  title: string;
  description: string;
  confirmLabel: string;
}

/**
 * Shared busy/error/notice state for Settings → Browser & network. One action
 * runs at a time across all cards; `runAction` never rejects and reports
 * failures through `error`.
 */
export function useBrowserSettingsFeedback() {
  const [busyAction, setBusyAction] = useGuardedState<string | null>(null);
  const [error, setError] = useGuardedState<string | null>(null);
  const [notice, setNotice] = useGuardedState<string | null>(null);

  const reportError = useCallback(
    (err: unknown) => setError(ipcErrorMessage(err, 'Something went wrong.')),
    [setError]
  );
  const clearError = useCallback(() => setError(null), [setError]);

  const runAction = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setBusyAction(label);
      setError(null);
      setNotice(null);
      try {
        await fn();
      } catch (err) {
        reportError(err);
      } finally {
        setBusyAction(null);
      }
    },
    [reportError, setBusyAction, setError, setNotice]
  );

  return { busyAction, error, notice, setNotice, reportError, clearError, runAction };
}

export type BrowserSettingsFeedback = ReturnType<typeof useBrowserSettingsFeedback>;
