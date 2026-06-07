import type { IpcMainInvokeEvent } from 'electron';
import { ComparisonWorkerClient } from '@flexcrew/core/services/datahub/comparison/workerClient.js';
import { RunComparisonSchema } from '@flexcrew/core/services/datahub/runComparison.js';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';

type Handle = (
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: any[]) => any
) => void;
/** Register worker-backed comparison IPC while scoping progress and cancellation to the requesting trusted renderer. */
export function registerComparisonHandlers(
  handle: Handle,
  client = new ComparisonWorkerClient(new URL('./comparisonWorker.js', import.meta.url))
): void {
  const requests = new Map<string, AbortController>();
  const token = {
    parse: (id: unknown) => {
      if (typeof id !== 'string' || !id.length || id.length > 150)
        throw new Error('Invalid comparison request ID.');
    },
  };
  handle('datahub:compare-runs', async (event, input: unknown, requestId: string) => {
    token.parse(requestId);
    const settings = RunComparisonSchema.parse(input);
    const key = `${event.sender.id}:${requestId}`;
    if (requests.has(key)) throw new Error('This comparison request is already running.');
    const controller = new AbortController();
    requests.set(key, controller);
    const destroyed = () => controller.abort();
    event.sender.once('destroyed', destroyed);
    try {
      return await client.compare(
        getStorageProvider().datahub.databasePath!,
        settings,
        controller.signal,
        (progress) => {
          if (!event.sender.isDestroyed())
            event.sender.send('datahub:comparison-progress', { requestId, ...progress });
        }
      );
    } finally {
      requests.delete(key);
      event.sender.removeListener('destroyed', destroyed);
    }
  });
  handle('datahub:cancel-comparison', (event, id: string) => {
    token.parse(id);
    requests.get(`${event.sender.id}:${id}`)?.abort();
  });
}
