import cron from 'node-cron';
import { BrowserWindow, Notification } from 'electron';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import type { DatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import {
  DataHubScheduledExecution,
  type ScheduledExtractionPort,
} from '@flexcrew/core/services/datahub/schedules/execution.js';
import {
  dataHubScheduleCron,
  dataHubScheduleSlot,
} from '@flexcrew/core/services/datahub/schedules/timing.js';
import { saveDataHubSchedule } from '@flexcrew/core/services/datahub/schedules/service.js';
import type { DataHubScheduleAlert } from '@flexcrew/core/types/datahubSchedule.js';
import { DataHubScheduledBrowser } from './scheduledBrowser.js';

/** Register local cron jobs and serialize native replay windows independently of conversational agent schedules. */
export class DataHubScheduleRunner {
  private jobs: cron.ScheduledTask[] = [];
  private readonly pending = new Map<string, AbortController>();
  private queue: Promise<unknown> = Promise.resolve();
  private readonly execution: DataHubScheduledExecution;
  private readonly browser: DataHubScheduledBrowser | null;
  private stopped = false;
  private started = false;
  constructor(
    private readonly store: DatasetStore = getStorageProvider().datahub.getRawStore!(),
    options: {
      preloadPath?: string;
      port?: ScheduledExtractionPort;
      notify?: (alert: DataHubScheduleAlert) => void;
    } = {}
  ) {
    this.browser = options.port
      ? null
      : new DataHubScheduledBrowser(
          options.preloadPath ??
            join(dirname(fileURLToPath(import.meta.url)), '../preload/datahubMonitor.cjs'),
          (id) => this.enqueue(id)
        );
    this.execution = new DataHubScheduledExecution(
      store,
      options.port ?? {
        run: (...args) => this.browser!.run(...args),
        changed: () => this.changed(),
        alert: (alert) => (options.notify ?? ((item) => this.notify(item)))(alert),
      }
    );
  }
  /** Broadcast only a refresh event; actual alert records remain protected by trusted application IPC. */
  changed(): void {
    for (const window of BrowserWindow.getAllWindows())
      if (!window.isDestroyed()) window.webContents.send('datahub:schedules-changed');
  }
  /** Send native notifications for durable actionable alerts, never for unchanged runs or baseline creation. */
  private notify(alert: DataHubScheduleAlert): void {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: `DataHub · ${alert.name}`,
      body:
        alert.kind === 'changes' || alert.kind === 'quality'
          ? alert.message
          : alert.kind === 'attention'
            ? 'Sign-in is needed. Open the scheduled browser to continue.'
            : 'The scheduled run needs attention. Open DataHub alerts for details.',
    });
    notification.on('click', () => {
      if (!this.browser?.open(alert.scheduleId)) BrowserWindow.getAllWindows()[0]?.show();
    });
    notification.show();
  }
  /** Recover interrupted leases once, then register the enabled definitions. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.stopped = false;
    this.execution.recoverInterrupted();
    this.refresh();
  }
  /** Revoke old timers and registry entries so repeated settings edits do not retain stopped jobs. */
  private clearJobs(): void {
    for (const job of this.jobs) job.stop();
    for (const [id, job] of cron.getTasks())
      if (this.jobs.includes(job)) cron.getTasks().delete(id);
    this.jobs = [];
  }
  /** Re-register future ticks without cancelling work already running under its own abort controller. */
  refresh(): void {
    this.clearJobs();
    if (this.stopped) return;
    for (const schedule of this.store.schedules.list())
      if (schedule.enabled) {
        this.jobs.push(
          cron.schedule(
            dataHubScheduleCron(schedule),
            () => {
              void this.enqueue(
                schedule.id,
                dataHubScheduleSlot(schedule.timezone),
                schedule.updatedAt
              ).catch((error) => console.error('DataHub scheduled run failed:', error));
            },
            { timezone: schedule.timezone, recoverMissedExecutions: false }
          )
        );
      }
    this.changed();
  }
  /** Save validated settings and apply their future ticks immediately. */
  save(sessionName: string, input: unknown) {
    const schedule = saveDataHubSchedule(this.store, sessionName, input);
    this.refresh();
    return schedule;
  }
  /** Remove a definition after any active execution has been stopped. */
  remove(id: string): void {
    if (this.pending.has(id))
      throw new Error('Cancel the queued or active run before removing its schedule.');
    this.store.transaction(() => this.store.schedules.delete(id));
    this.refresh();
  }
  /** Queue one execution per schedule, preserving its original due-minute and configuration revision. */
  async enqueue(id: string, slot?: string, revision?: string) {
    if (this.stopped) throw new Error('The DataHub scheduler is stopped.');
    if (this.pending.has(id)) {
      if (slot) return null;
      throw new Error('This scheduled run is already queued or running.');
    }
    if (!this.store.schedules.get(id)) throw new Error('Scheduled template not found.');
    const controller = new AbortController();
    this.pending.set(id, controller);
    this.changed();
    const task = this.queue
      .catch(() => {})
      .then(() => this.execution.execute(id, controller.signal, slot, revision));
    this.queue = task;
    try {
      const outcome = await task;
      if (outcome) {
        const result = outcome.result;
        this.browser?.complete(
          id,
          result
            ? {
                status: 'success',
                message:
                  (result.qualityReport?.status === 'warning' ? result.summary + ' ' : '') +
                  (outcome.status === 'baseline'
                    ? 'Baseline established. Future runs will check for changes.'
                    : outcome.status === 'unchanged'
                      ? 'No changes found. Records saved successfully.'
                      : 'Changes found. Records saved successfully.'),
                qualityWarning: result.qualityReport?.status === 'warning',
                rowCount: result.rowCount,
                durationMs: result.durationMs,
                datasetId: result.datasetId,
                runId: result.runId,
                counts: outcome.changes,
              }
            : {
                status: outcome.status === 'cancelled' ? 'cancelled' : 'error',
                message: outcome.error ?? 'Run did not complete.',
              },
          Boolean(slot)
        );
      }
      return outcome;
    } finally {
      if (this.pending.get(id) === controller) this.pending.delete(id);
      this.changed();
    }
  }
  /** Cancel queued or active work without treating the cancellation as a data-change alert. */
  cancel(id: string): void {
    const controller = this.pending.get(id);
    controller?.abort();
    // A queued item owns no browser lease; release its controls immediately instead of waiting behind another run.
    if (controller && !this.store.schedules.get(id)?.activeToken) {
      this.pending.delete(id);
      const schedule = this.store.schedules.get(id);
      if (schedule)
        this.store.schedules.put({
          ...schedule,
          lastStatus: 'cancelled',
          lastMessage: 'Queued run cancelled.',
        });
    }
    this.changed();
  }
  /** Expose queue state alongside persisted status so the UI never mistakes queued work for idle. */
  state() {
    return {
      schedules: this.store.schedules.list(),
      alerts: this.store.schedules.alerts(),
      unreadCount: this.store.schedules.unreadCount(),
      pendingIds: [...this.pending.keys()],
    };
  }
  /** Open the dedicated browser without changing the main chat or its current tab. */
  async open(id: string): Promise<void> {
    const schedule = this.store.schedules.get(id);
    if (!schedule) throw new Error('Scheduled template not found.');
    if (!this.browser) throw new Error('The native schedule browser is unavailable.');
    await this.browser.show(schedule);
  }
  /** Stop timers and cooperative work before releasing native monitor windows. */
  stop(): void {
    this.stopped = true;
    this.clearJobs();
    for (const controller of this.pending.values()) controller.abort();
    this.browser?.dispose();
  }
}
let runner: DataHubScheduleRunner | undefined;
/** Lazily create one application-wide DataHub scheduler without starting tasks from a module import. */
export function getDataHubScheduleRunner(): DataHubScheduleRunner {
  return (runner ??= new DataHubScheduleRunner());
}
