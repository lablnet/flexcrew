import type { Database } from '../../../core/ports/database.js';
import type { Logger } from '../../../lib/logger/index.js';
import { appendTerminalError, cancelRequested, failAllStale, heartbeat, purgeEventsOlderThan, STALE_MESSAGE } from '../model/runModel.js';
import type { RunManager } from './runManager.js';

const TICK_MS = 5_000;
const HEARTBEAT_EVERY_MS = 15_000;
const SWEEP_EVERY_MS = 30_000;
const PURGE_EVERY_MS = 60 * 60_000;
const EVENT_RETENTION_HOURS = 24;

/**
 * Background duties of the instance that owns runs: keep their heartbeat fresh, notice cancellation requested
 * from another instance, fail runs whose owner died, and purge old event rows.
 */
export class RunSupervisor {
  private timer: NodeJS.Timeout | null = null;
  private lastHeartbeat = 0;
  private lastSweep = 0;
  private lastPurge = 0;

  /** `hourlyJobs` run about once an hour (e.g. purging abandoned uploads). */
  constructor(private readonly db: Database, private readonly manager: RunManager, private readonly logger: Logger, private readonly hourlyJobs: ReadonlyArray<() => Promise<unknown>> = []) {}

  start(): void {
    this.timer = setInterval(() => { void this.tick(); }, TICK_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One pass of the duties that are due. Exposed so tests can drive it without waiting. */
  async tick(now = Date.now()): Promise<void> {
    try {
      const mine = this.manager.activeRuns();
      const ids = mine.map((run) => run.id);

      for (const id of await cancelRequested(this.db, ids)) this.manager.activeRuns().find((run) => run.id === id)?.abort.abort();

      if (now - this.lastHeartbeat >= HEARTBEAT_EVERY_MS) { this.lastHeartbeat = now; await heartbeat(this.db, ids); }

      if (now - this.lastSweep >= SWEEP_EVERY_MS) {
        this.lastSweep = now;
        for (const id of await failAllStale(this.db)) {
          // Subscribers on other instances wait for a terminal event; tell them the run is over.
          await appendTerminalError(this.db, id, STALE_MESSAGE);
        }
      }
      if (now - this.lastPurge >= PURGE_EVERY_MS) { this.lastPurge = now; await purgeEventsOlderThan(this.db, EVENT_RETENTION_HOURS);
        for (const job of this.hourlyJobs) await job().catch((error) => this.logger.error({ err: error }, 'run.maintenance_job_failed'));
      }
    } catch (error) {
      this.logger.error({ err: error }, 'run.supervisor_failed');
    }
  }
}
