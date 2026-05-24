import type { DataHubDatabase } from '../database.js';
import type { DataHubSchedule, DataHubScheduleAlert } from '../../../types/datahubSchedule.js';
import { TableRepository } from '../../../db/orm.js';

type ScheduleRow = {
  id: string;
  template_id: string;
  data_json: string;
  active_token: string | null;
  last_slot: string | null;
};

type AlertRow = {
  id: string;
  schedule_id: string;
  data_json: string;
  created_at: string;
  read_at: string | null;
  dedupe_key: string;
};

/** Persist schedule configuration, execution leases, and alert acknowledgement on the owning catalog connection. */
export class DataHubScheduleStore {
  private readonly schedulesRepo: TableRepository<ScheduleRow>;
  private readonly alertsRepo: TableRepository<AlertRow>;

  constructor(private readonly db: DataHubDatabase) {
    this.schedulesRepo = new TableRepository<ScheduleRow>(this.db as any, 'datahub_schedules');
    this.alertsRepo = new TableRepository<AlertRow>(this.db as any, 'datahub_schedule_alerts');
  }

  /** Decode atomic lease columns independently of the serialized configuration. */
  private decode(row: any): DataHubSchedule | null {
    return row
      ? {
          ...JSON.parse(row.data_json),
          activeToken: row.active_token ?? undefined,
          lastSlot: row.last_slot ?? undefined,
        }
      : null;
  }
  /** Read a schedule by its stable ID. */
  get(id: string): DataHubSchedule | null {
    return this.decode(this.schedulesRepo.findById(id));
  }
  /** Read the single schedule attached to a saved template. */
  forTemplate(id: string): DataHubSchedule | null {
    return this.decode(this.schedulesRepo.findOne({ template_id: id }));
  }
  /** List schedules, including disabled definitions and their last outcomes. */
  list(): DataHubSchedule[] {
    return this.schedulesRepo
      .find({ orderBy: 'rowid DESC' })
      .map((row) => this.decode(row)!);
  }
  /** Update JSON state without changing the separately owned execution lease or due-minute marker. */
  put(schedule: DataHubSchedule): void {
    const { activeToken, lastSlot, ...data } = schedule;
    this.schedulesRepo.upsert(
      {
        id: schedule.id,
        template_id: schedule.templateId,
        data_json: JSON.stringify(data),
      },
      'id',
      ['data_json']
    );
  }
  /** Atomically acquire one execution, rejecting a repeated due minute or stale queued configuration. */
  claim(id: string, token: string, slot?: string, revision?: string): DataHubSchedule | null {
    return this.db.transaction(() => {
      const current = this.get(id);
      if (
        !current ||
        current.activeToken ||
        (slot && (!current.enabled || current.lastSlot === slot)) ||
        (revision && current.updatedAt !== revision)
      )
        return null;
      this.db
        .prepare(
          'UPDATE datahub_schedules SET active_token=?,last_slot=COALESCE(?,last_slot) WHERE id=? AND active_token IS NULL'
        )
        .run(token, slot ?? null, id);
      if (this.get(id)?.activeToken !== token) return null;
      const claimed = {
        ...current,
        activeToken: token,
        lastRunAt: new Date().toISOString(),
        lastStatus: 'running' as const,
        lastMessage: 'Starting scheduled extraction…',
      };
      this.put(claimed);
      return claimed;
    })();
  }
  /** Complete only the execution that still owns the lease, preserving any newer definition. */
  finish(id: string, token: string, patch: Partial<DataHubSchedule>): DataHubSchedule | null {
    return this.db.transaction(() => {
      const current = this.get(id);
      if (!current || current.activeToken !== token) return null;
      const next = { ...current, ...patch };
      this.put(next);
      this.schedulesRepo.update({ id, active_token: token }, { active_token: null });
      return this.get(id);
    })();
  }
  /** Persist a notification exactly once and report whether it is newly created. */
  addAlert(alert: DataHubScheduleAlert, dedupe: string): boolean {
    this.alertsRepo.upsert(
      {
        id: alert.id,
        schedule_id: alert.scheduleId,
        data_json: JSON.stringify(alert),
        created_at: alert.createdAt,
        dedupe_key: dedupe,
      },
      'dedupe_key',
      []
    );
    return !!this.alertsRepo.findById(alert.id);
  }
  /** Read recent retained alerts; unread alerts survive restarts and OS notification suppression. */
  alerts(limit = 100): DataHubScheduleAlert[] {
    return this.alertsRepo
      .find({ orderBy: 'created_at DESC, rowid DESC', limit })
      .map((row) => ({ ...JSON.parse(row.data_json), readAt: row.read_at ?? undefined }));
  }
  /** Count all unread entries independently of the inbox preview limit. */
  unreadCount(): number {
    return this.alertsRepo.count({ read_at: null });
  }
  /** Read one alert for comparison or acknowledgement without relying on a truncated inbox. */
  alert(id: string): DataHubScheduleAlert | null {
    const row = this.alertsRepo.findById(id);
    return row ? { ...JSON.parse(row.data_json), readAt: row.read_at ?? undefined } : null;
  }
  /** Mark an alert as read without deleting its comparison history. */
  acknowledge(id: string): void {
    this.alertsRepo.update({ id }, { read_at: new Date().toISOString() });
  }
  /** Acknowledge the full inbox explicitly, including older entries outside the bounded preview. */
  acknowledgeAll(): void {
    this.alertsRepo.update({ read_at: null }, { read_at: new Date().toISOString() });
  }
  /** Remove a definition and its alerts only after its active execution has ended. */
  delete(id: string): void {
    if (this.get(id)?.activeToken)
      throw new Error('Cancel the active scheduled run before removing this schedule.');
    this.alertsRepo.delete({ schedule_id: id });
    this.schedulesRepo.deleteById(id);
  }
  /** Stop schedules whose dataset was intentionally removed; do not silently recreate deleted data. */
  datasetDeleted(id: string): void {
    for (const schedule of this.list())
      if (schedule.datasetId === id)
        this.put({
          ...schedule,
          datasetId: undefined,
          baselineRunId: undefined,
          enabled: false,
          lastStatus: 'idle',
          lastMessage: 'Dataset deleted. Enable this schedule to establish a new baseline.',
          updatedAt: new Date().toISOString(),
        });
  }
}
