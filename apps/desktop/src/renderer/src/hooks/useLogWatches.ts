import { useCallback, useEffect, useState } from 'react';
import type { LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';
import type { LogWatchesView } from '../../../shared/types/server.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { alertPrompt, machineOfAlert, openAlerts } from '../lib/logWatches.js';
import { PREFILL_DELAY_MS } from './useStartTask.js';

const EMPTY: LogWatchesView = { watches: [], alerts: [] };

/**
 * The log watches and their alerts while the dialog is open: pause or resume, remove, dismiss, and
 * "Look into it", which starts a Server chat on the alert's machine with the alert in the message
 * box (the user sends it). Watches are added by the Server agent, after the user approves.
 */
export function useLogWatches(open: boolean, onClose: () => void, startServerChat: (machineId: string) => Promise<void>) {
  const [view, setView] = useState<LogWatchesView>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(() => {
    setNow(new Date());
    void window.agentApi.listLogWatches().then(setView, failure => setError(ipcErrorMessage(failure, 'The log watches could not be loaded.')));
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setError(null);
    load();
    return window.agentApi.onLogWatchesChanged(load);
  }, [open, load]);

  const run = useCallback(async (key: string, action: () => Promise<LogWatchesView | void>) => {
    setBusy(key);
    setError(null);
    try {
      const next = await action();
      if (next) setView(next);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'That did not work.'));
    } finally {
      setBusy(null);
    }
  }, []);

  const setEnabled = useCallback((id: string, enabled: boolean) => void run(id, () => window.agentApi.setLogWatchEnabled(id, enabled)), [run]);
  const remove = useCallback((id: string) => void run(id, () => window.agentApi.removeLogWatch(id)), [run]);
  const dismiss = useCallback((id: string) => void run(id, () => window.agentApi.dismissLogWatchAlert(id)), [run]);

  const lookInto = useCallback((alert: LogWatchAlert) => {
    const machineId = machineOfAlert(view, alert);
    if (!machineId) return;
    void run(alert.id, async () => {
      await startServerChat(machineId);
      // After the new chat's composer has mounted; the text is only put there, never sent.
      window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: alertPrompt(alert) }), PREFILL_DELAY_MS);
      onClose();
    });
  }, [view, run, startServerChat, onClose]);

  return { watches: view.watches, alerts: openAlerts(view), canLookInto: (alert: LogWatchAlert) => !!machineOfAlert(view, alert), now, busy, error, setEnabled, remove, dismiss, lookInto };
}

export type LogWatchesController = ReturnType<typeof useLogWatches>;
