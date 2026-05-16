import { qualitySummary } from '../quality/checks.js';
import { createHash, randomUUID } from 'node:crypto';
import type { DataHubSchedule, DataHubScheduleAlert } from '../../../types/datahubSchedule.js';
import type { DataHubRunResult } from '../../../types/datahub.js';
import type { DatasetStore } from '../datasetStore.js';
import { compareScheduledRecords } from './comparison.js';
import { scheduleAlert } from './service.js';

export interface ScheduledExtractionPort {
  run(
    schedule: DataHubSchedule,
    signal: AbortSignal,
    onWaiting: () => void,
    automatic?: boolean
  ): Promise<DataHubRunResult>;
  changed(): void;
  alert(alert: DataHubScheduleAlert): void;
}
/** Execute persisted schedules without an LLM, advancing the comparison baseline only after a usable successful run. */
export class DataHubScheduledExecution {
  constructor(
    private readonly store: DatasetStore,
    private readonly port: ScheduledExtractionPort
  ) {}
  /** Publish best-effort host events; a denied OS notification must never turn a successful extraction into a failure. */
  private publish(alert?: DataHubScheduleAlert): void {
    try {
      this.port.changed();
    } catch {}
    if (alert)
      try {
        this.port.alert(alert);
      } catch {}
  }
  /** Retain an alert before asking the host to notify, with a stable deduplication key. */
  private notify(alert: DataHubScheduleAlert, key: string): void {
    if (this.store.schedules.addAlert(alert, key)) this.publish(alert);
  }
  /** Recover abandoned leases once on app startup, retaining previous successful records and baseline IDs. */
  recoverInterrupted(): void {
    for (const schedule of this.store.schedules.list())
      if (schedule.activeToken) {
        const token = schedule.activeToken;
        const message =
          'The app closed during the previous scheduled run. The last successful baseline was preserved.';
        this.store.transaction(() => {
          // The interrupted extractor may have persisted a running dataset entry before the process stopped.
          if (schedule.datasetId)
            for (const run of this.store.getRuns(schedule.datasetId))
              if (run.id === schedule.lastRunId && run.status === 'running')
                this.store.saveRun({
                  ...run,
                  status: 'cancelled',
                  error: message,
                  completedAt: new Date().toISOString(),
                });
          this.store.schedules.finish(schedule.id, token, {
            lastStatus: 'interrupted',
            lastMessage: message,
          });
        });
        this.notify(scheduleAlert(schedule, 'error', message), schedule.id + ':recovered:' + token);
      }
  }
  /** Run once under an atomic lease; scheduled slot IDs suppress duplicates across callbacks and restarts. */
  async execute(id: string, signal: AbortSignal, slot?: string, revision?: string) {
    if (signal.aborted) return null;
    const token = randomUUID();
    const schedule = this.store.schedules.claim(id, token, slot, revision);
    if (!schedule) return null;
    this.publish();
    try {
      const result = await this.port.run(
        schedule,
        signal,
        () => {
          const current = this.store.schedules.get(id);
          if (current?.activeToken !== token) return;
          this.store.schedules.put({
            ...current,
            lastStatus: 'waiting',
            lastMessage:
              'Sign-in needed. Open the scheduled browser, finish signing in, then Continue.',
          });
          this.notify(
            scheduleAlert(
              current,
              'attention',
              'Sign-in or human verification is required. Open the scheduled browser to continue.'
            ),
            id + ':attention:' + token
          );
        },
        Boolean(slot)
      );
      if (signal.aborted) throw new Error('Scheduled run cancelled.');
      const current = this.store.schedules.get(id);
      if (current?.activeToken !== token) return null;
      const dataset = this.store.getDataset(result.datasetId);
      const run = this.store
        .getRuns(result.datasetId)
        .find((run) => run.id === result.runId && run.status === 'completed');
      if (!dataset || !run)
        throw new Error('The scheduled extraction did not persist a successful dataset run.');
      const rows = this.store.getAllItems(result.datasetId, result.runId).map((item) => item.data);
      if (!rows.length)
        throw new Error(
          'The scheduled extraction returned no records. The previous baseline was preserved.'
        );
      // Validate identities even on the first baseline, so duplicate keys cannot hide later changes.
      compareScheduledRecords(rows, rows, current.keyField);
      const previous =
        current.datasetId === result.datasetId && current.baselineRunId
          ? this.store
              .getRuns(result.datasetId)
              .find((run) => run.id === current.baselineRunId && run.status === 'completed')
          : undefined;
      const changes = previous
        ? compareScheduledRecords(
            this.store.getAllItems(result.datasetId, previous.id).map((item) => item.data),
            rows,
            current.keyField
          )
        : null;
      const changed = !!changes && Object.values(changes.counts).some(Boolean);
      const comparisonMessage = !previous
        ? `Baseline established: ${rows.length} records.`
        : changed
          ? `${changes!.counts.added} added · ${changes!.counts.removed} removed · ${changes!.counts.updated} updated`
          : `No changes: ${rows.length} records checked.`;
      const qualityWarning =
        run.qualityReport?.status === 'warning' ? run.qualityReport : undefined;
      const qualityHash = qualityWarning
        ? createHash('sha256')
            .update(
              JSON.stringify([qualityWarning.rules, qualityWarning.counts, qualityWarning.issues])
            )
            .digest('hex')
        : undefined;
      const message =
        comparisonMessage + (qualityWarning ? ' ' + qualitySummary(qualityWarning) : '');
      let qualityAlert: DataHubScheduleAlert | undefined;
      let changeAlert: DataHubScheduleAlert | undefined;
      this.store.transaction(() => {
        const next = this.store.schedules.finish(id, token, {
          datasetId: result.datasetId,
          baselineRunId: result.runId,
          lastRunId: result.runId,
          lastStatus: !previous ? 'baseline' : changed ? 'changed' : 'unchanged',
          lastMessage: message,
          lastErrorHash: undefined,
          lastQualityHash: qualityHash,
        });
        if (next && qualityWarning && qualityHash !== current.lastQualityHash) {
          const alert = scheduleAlert(next, 'quality', qualitySummary(qualityWarning), {
            datasetId: result.datasetId,
            runId: result.runId,
          });
          if (this.store.schedules.addAlert(alert, id + ':quality:' + result.runId))
            qualityAlert = alert;
        }
        if (next && changed) {
          const alert = scheduleAlert(next, 'changes', message, {
            datasetId: result.datasetId,
            runId: result.runId,
            baselineRunId: previous!.id,
            keyField: current.keyField,
            counts: changes!.counts,
          });
          if (this.store.schedules.addAlert(alert, id + ':changes:' + result.runId))
            changeAlert = alert;
        }
      });
      this.publish(changeAlert);
      if (qualityAlert) this.publish(qualityAlert);
      return {
        result,
        status: !previous ? 'baseline' : changed ? 'changed' : 'unchanged',
        changes: changes?.counts,
      };
    } catch (cause) {
      const current = this.store.schedules.get(id);
      if (current?.activeToken !== token) return null;
      const message = cause instanceof Error ? cause.message : String(cause);
      const cancelled = signal.aborted || (cause as { code?: string })?.code === 'CANCELLED';
      const hash = createHash('sha256').update(message).digest('hex');
      this.store.schedules.finish(id, token, {
        lastStatus: cancelled ? 'cancelled' : 'error',
        lastMessage: message,
        lastErrorHash: cancelled ? current.lastErrorHash : hash,
      });
      if (!cancelled && current.lastErrorHash !== hash)
        this.notify(scheduleAlert(current, 'error', message), id + ':error:' + token);
      this.publish();
      return { status: cancelled ? 'cancelled' : 'error', error: message };
    }
  }
}
