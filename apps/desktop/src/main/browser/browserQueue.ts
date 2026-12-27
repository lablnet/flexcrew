import { BrowserRun } from './browserRun.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import {
  DataHubOperationError,
  runFailureStatus,
} from '@flexcrew/core/services/datahub/operationErrors.js';

interface QueueHooks {
  isCurrent(): boolean;
  isActive(): boolean;
  drain(): Promise<void>;
  /** Throws when the operation must not start now. Nothing has run at that point. */
  mayStart(): void;
  pause(reason: DataHubBrowserState['pauseReason']): void;
  publish(): void;
  failure(error: unknown): void;
}

/** Serialize browser work and supervise ownership, deadlines, cancellation, and terminal progress. */
export async function queueBrowserOperation<T>(
  entry: BrowserSession,
  signal: AbortSignal | undefined,
  operation: (entry: BrowserSession, check: () => void) => Promise<T>,
  hooks: QueueHooks
): Promise<T> {
  let owned: BrowserRun | undefined;
  let epoch = entry.epoch;
  const interactionEpoch = entry.interactionEpoch;
  /** Reject only the actual invalidation reason so the agent can choose the correct recovery. */
  const check = () => {
    if (signal?.aborted)
      throw new DataHubOperationError(
        'CANCELLED',
        'Browser request interrupted because this turn was stopped. Send a new request to continue.'
      );
    owned?.check();
    if (!hooks.isCurrent())
      throw new Error('This browser session was closed or replaced. Open the page again.');
    if (!hooks.isActive())
      throw new Error('The DataHub browser pane is hidden. Show the browser pane and retry.');
    if (entry.state.paused)
      throw new Error(
        'Browser automation paused or interrupted. Resume browser control before retrying.'
      );
    if (entry.proxyError) throw entry.proxyError;
    if (entry.epoch !== epoch)
      throw new DataHubOperationError(
        'PAGE_CHANGED',
        'Browser control changed during this operation. Take a fresh snapshot and retry.'
      );
  };
  const queued = entry.queue
    .catch(() => {})
    .then(async () => {
      await entry.networkReady;
      entry.proxyError = undefined;
      await hooks.drain();
      // A hide/show layout cycle can finish before a fresh command starts. It
      // invalidates running actions, but should not reject an unstarted action.
      if (hooks.isActive() && !entry.state.paused && entry.interactionEpoch === interactionEpoch)
        epoch = entry.epoch;

      hooks.mayStart();
      check();
      entry.state.error = undefined;
      const task = new BrowserRun(() => {
        if (!entry.view.webContents.isDestroyed()) entry.view.webContents.stop();
      });
      entry.run = task;
      owned = task;
      /** Stop the native navigation immediately when the enclosing agent turn is canceled. */
      const onAbort = () => {
        task.cancel();
        hooks.pause('interrupted');
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      entry.running = true;
      try {
        const result = await operation(entry, check);
        check();
        if (entry.state.execution?.id === task.id && entry.state.execution.status === 'running')
          entry.state.execution = {
            ...entry.state.execution,
            status: 'completed',
            message: 'Browser action completed.',
          };
        return result;
      } finally {
        task.dispose();
        entry.run = undefined;
        entry.running = false;
        signal?.removeEventListener('abort', onAbort);
        hooks.publish();
      }
    });
  entry.queue = queued;
  try {
    return await queued;
  } catch (error) {
    if (entry.state.execution?.status === 'running' || entry.state.execution?.status === 'waiting')
      entry.state.execution = {
        ...entry.state.execution,
        status: runFailureStatus(error),
        message: error instanceof Error ? error.message : String(error),
      };
    hooks.failure(error);
    throw error;
  }
}
