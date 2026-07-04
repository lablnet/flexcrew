import type { Database } from '../../../core/ports/database.js';
import type { Logger } from '../../../lib/logger/index.js';
import { appendEvents } from '../model/runModel.js';
import type { ActiveRun, RunEvent } from './runManager.js';

const FLUSH_INTERVAL_MS = 150;

/**
 * Writes each run's events to Postgres in small batches, so any API instance can replay and follow a run
 * that another instance owns. Event ids are stored as-is, so a client can resume on a different instance.
 */
export class RunEventPersister {
  constructor(private readonly db: Database, private readonly logger: Logger) {}

  attach(run: ActiveRun): void {
    let buffer: RunEvent[] = [];
    let timer: NodeJS.Timeout | null = null;
    let chain: Promise<void> = Promise.resolve();

    const flush = (): void => {
      if (timer) { clearTimeout(timer); timer = null; }
      const batch = buffer;
      buffer = [];
      if (!batch.length) return;
      // Writes are chained so batches land in order even when the database is slow.
      chain = chain
        .then(() => appendEvents(this.db, run.id, batch))
        .catch((error) => this.logger.error({ err: error, runId: run.id }, 'run.events_persist_failed'));
    };

    run.persisted = () => { flush(); return chain; };
    run.onEvent = (event) => {
      buffer.push(event);
      if (event.type === 'done' || event.type === 'error') flush();
      else timer ??= setTimeout(flush, FLUSH_INTERVAL_MS);
    };
  }
}
