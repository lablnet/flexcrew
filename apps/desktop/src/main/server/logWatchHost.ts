/**
 * Desktop side of log watches (`docs/server-agent.md`). Core owns the rules, the store and the
 * checks (`services/server/logWatch/`); this module only runs them on a one-minute timer while the app
 * is open, turns a new alert into a notification, and answers the renderer's list, pause, remove and
 * dismiss requests. Every input from the renderer is checked here.
 */
import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { serverShellForConnection, type ServerShell } from '@flexcrew/core/services/server/serverShell.js';
import { LogWatchRunner } from '@flexcrew/core/services/server/logWatch/watchRunner.js';
import { isAlertId, isWatchId, sourceLabel, type LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';
import { newAlertId, type LogWatchStore } from '@flexcrew/core/services/server/logWatch/watchStore.js';
import type { LogWatchesView } from '../../shared/types/server.js';

export interface LogWatchHostDeps {
  store: LogWatchStore;
  /** The saved machine with this id, or null when it was removed. */
  connectionOf(id: string): Promise<RemoteConnection | null>;
  /** Shows a new alert to the user. */
  notify(alert: LogWatchAlert): void;
  /** Tells open windows the list changed. */
  changed(): void;
  /** Calls `tick` every `ms` until the returned function is called. */
  every(ms: number, tick: () => void): () => void;
  now?: () => Date;
  shellFor?: (connection: RemoteConnection) => ServerShell;
}

/** How often due watches are looked for. Each watch still runs at its own interval. */
export const LOG_WATCH_TICK_MS = 60_000;

export function createLogWatchHost(deps: LogWatchHostDeps) {
  const now = deps.now ?? (() => new Date());
  const runner = new LogWatchRunner({
    store: deps.store,
    async shellFor(machineId) {
      const connection = await deps.connectionOf(machineId);
      if (!connection) throw new Error('The machine is no longer saved. Remove this watch or add the machine again.');
      return (deps.shellFor ?? serverShellForConnection)(connection);
    },
    now,
    newAlertId,
    onAlert: alert => deps.notify(alert),
    onChanged: () => deps.changed(),
  });
  let stop: (() => void) | null = null;
  const tick = (now?: ReadonlySet<string>) => { void runner.runDue(now).catch(error => console.error('Log watch check failed:', error)); };

  return {
    /** Start checking; the first round runs at once. */
    start(): void {
      if (stop) return;
      stop = deps.every(LOG_WATCH_TICK_MS, () => tick());
      tick();
    },
    stop(): void {
      stop?.();
      stop = null;
    },
    /** What the renderer may see: no cursors, alerts newest first. */
    list(): LogWatchesView {
      const { watches, alerts } = deps.store.read();
      return {
        watches: watches.map(watch => ({
          id: watch.id,
          machineId: watch.machineId,
          machine: watch.machine,
          source: sourceLabel(watch.source),
          kind: 'unit' in watch.source ? 'service' : 'file',
          phrases: watch.phrases,
          everyMinutes: watch.everyMinutes,
          enabled: watch.enabled,
          ...(watch.lastCheckedAt ? { lastCheckedAt: watch.lastCheckedAt } : {}),
          ...(watch.lastError ? { lastError: watch.lastError } : {}),
        })),
        alerts: [...alerts].reverse(),
      };
    },
    setEnabled(id: unknown, enabled: unknown): LogWatchesView {
      if (!isWatchId(id) || typeof enabled !== 'boolean') throw new Error('Invalid watch.');
      deps.store.update(id, { enabled });
      // Resuming checks at once, from where it stopped: lines written while paused are still new.
      if (enabled) tick(new Set([id]));
      deps.changed();
      return this.list();
    },
    remove(id: unknown): LogWatchesView {
      if (!isWatchId(id)) throw new Error('Invalid watch.');
      deps.store.remove(id);
      deps.changed();
      return this.list();
    },
    dismiss(id: unknown): LogWatchesView {
      if (!isAlertId(id)) throw new Error('Invalid alert.');
      deps.store.dismissAlert(id);
      deps.changed();
      return this.list();
    },
  };
}

export type LogWatchHost = ReturnType<typeof createLogWatchHost>;
