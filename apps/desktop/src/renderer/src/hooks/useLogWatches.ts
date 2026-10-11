import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';
import type { LogWatchesView } from '../../../shared/types/server.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { latestRequest } from '../lib/latestRequest.js';
import { alertPrompt, alertRow, machineOfAlert, openAlerts, watchRow } from '../lib/logWatches.js';
import { PREFILL_DELAY_MS } from './useStartTask.js';

const EMPTY: LogWatchesView = { watches: [], alerts: [] };

/**
 * The log watches and their alerts while the dialog is open: pause or resume, remove, dismiss, and
 * "Look into it", which starts a Server chat on the alert's machine with the alert in the message
 * box (the user sends it). Watches are added by the Server agent, after the user approves.
 *
 * Loads (on open and on every `server:watches-changed`) and actions can overlap; only the newest
 * answer is shown, and nothing lands after the dialog closed.
 */
export function useLogWatches(open: boolean, onClose: () => void, startServerChat: (machineId: string) => Promise<void>) {
  const [view, setView] = useState<LogWatchesView>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const requests = useRef(latestRequest()).current;

  const show = useCallback(async (request: () => Promise<LogWatchesView | void>, failure: string) => {
    const current = requests.begin();
    try {
      const next = await request();
      if (!current()) return;
      if (next) setView(next);
      setNow(new Date());
      setError(null);
    } catch (problem) {
      if (current()) setError(ipcErrorMessage(problem, failure));
    }
  }, [requests]);

  const load = useCallback(() => void show(() => window.agentApi.listLogWatches(), 'The log watches could not be loaded.'), [show]);

  useEffect(() => {
    if (!open) return undefined;
    setError(null);
    load();
    const stop = window.agentApi.onLogWatchesChanged(load);
    return () => { stop(); requests.cancel(); };
  }, [open, load, requests]);

  const act = useCallback(async (key: string, action: () => Promise<LogWatchesView | void>) => {
    setBusy(key);
    try {
      await show(action, 'That did not work.');
    } finally {
      setBusy(null);
    }
  }, [show]);

  const setEnabled = useCallback((id: string, enabled: boolean) => void act(id, () => window.agentApi.setLogWatchEnabled(id, enabled)), [act]);
  const remove = useCallback((id: string) => void act(id, () => window.agentApi.removeLogWatch(id)), [act]);
  const dismiss = useCallback((id: string) => void act(id, () => window.agentApi.dismissLogWatchAlert(id)), [act]);

  const lookInto = useCallback((alert: LogWatchAlert) => {
    const machineId = machineOfAlert(view, alert);
    if (!machineId) return;
    void act(alert.id, async () => {
      await startServerChat(machineId);
      // After the new chat's composer has mounted; the text is only put there, never sent.
      window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: alertPrompt(alert) }), PREFILL_DELAY_MS);
      onClose();
    });
  }, [view, act, startServerChat, onClose]);

  const alerts = useMemo(() => openAlerts(view).map(alert => ({ alert, row: alertRow(alert, now, !!machineOfAlert(view, alert)) })), [view, now]);
  const watches = useMemo(() => view.watches.map(watch => ({ watch, row: watchRow(watch, now) })), [view, now]);

  return { watches, alerts, busy, error, setEnabled, remove, dismiss, lookInto };
}

export type LogWatchesController = ReturnType<typeof useLogWatches>;
