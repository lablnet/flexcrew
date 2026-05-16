import type { DataHubDatabase } from '../database.js';
import type { DataHubSchedule, DataHubScheduleAlert } from '../../../types/datahubSchedule.js';

/** Persist schedule configuration, execution leases, and alert acknowledgement on the owning catalog connection. */
export class DataHubScheduleStore {
  constructor(private readonly db: DataHubDatabase) {}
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
    return this.decode(this.db.prepare('SELECT * FROM datahub_schedules WHERE id=?').get(id));
  }
  /** Read the single schedule attached to a saved template. */
  forTemplate(id: string): DataHubSchedule | null {
    return this.decode(
      this.db.prepare('SELECT * FROM datahub_schedules WHERE template_id=?').get(id)
    );
  }
  /** List schedules, including disabled definitions and their last outcomes. */
  list(): DataHubSchedule[] {
    return this.db
      .prepare('SELECT * FROM datahub_schedules ORDER BY rowid DESC')
      .all()
      .map((row) => this.decode(row)!);
  }
  /** Update JSON state without changing the separately owned execution lease or due-minute marker. */
  put(schedule: DataHubSchedule): void {
    const { activeToken, lastSlot, ...data } = schedule;
    this.db
      .prepare(
        'INSERT INTO datahub_schedules(id,template_id,data_json) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json'
      )
      .run(schedule.id, schedule.templateId, JSON.stringify(data));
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
      this.db
        .prepare('UPDATE datahub_schedules SET active_token=NULL WHERE id=? AND active_token=?')
        .run(id, token);
      return this.get(id);
    })();
  }
  /** Persist a notification exactly once and report whether it is newly created. */
  addAlert(alert: DataHubScheduleAlert, dedupe: string): boolean {
    this.db
      .prepare(
        'INSERT INTO datahub_schedule_alerts(id,schedule_id,data_json,created_at,dedupe_key) VALUES(?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING'
      )
      .run(alert.id, alert.scheduleId, JSON.stringify(alert), alert.createdAt, dedupe);
    return !!this.db.prepare('SELECT id FROM datahub_schedule_alerts WHERE id=?').get(alert.id);
  }
  /** Read recent retained alerts; unread alerts survive restarts and OS notification suppression. */
  alerts(limit = 100): DataHubScheduleAlert[] {
    return this.db
      .prepare(
        'SELECT data_json,read_at FROM datahub_schedule_alerts ORDER BY created_at DESC,rowid DESC LIMIT ?'
      )
      .all(limit)
      .map((row) => ({ ...JSON.parse(row.data_json), readAt: row.read_at ?? undefined }));
  }
  /** Count all unread entries independently of the inbox preview limit. */
  unreadCount(): number {
    return this.db
      .prepare('SELECT COUNT(*) AS count FROM datahub_schedule_alerts WHERE read_at IS NULL')
      .get().count;
  }
  /** Read one alert for comparison or acknowledgement without relying on a truncated inbox. */
  alert(id: string): DataHubScheduleAlert | null {
    const row = this.db
      .prepare('SELECT data_json,read_at FROM datahub_schedule_alerts WHERE id=?')
      .get(id);
    return row ? { ...JSON.parse(row.data_json), readAt: row.read_at ?? undefined } : null;
  }
  /** Mark an alert as read without deleting its comparison history. */
  acknowledge(id: string): void {
    this.db
      .prepare('UPDATE datahub_schedule_alerts SET read_at=? WHERE id=?')
      .run(new Date().toISOString(), id);
  }
  /** Acknowledge the full inbox explicitly, including older entries outside the bounded preview. */
  acknowledgeAll(): void {
    this.db
      .prepare('UPDATE datahub_schedule_alerts SET read_at=? WHERE read_at IS NULL')
      .run(new Date().toISOString());
  }
  /** Remove a definition and its alerts only after its active execution has ended. */
  delete(id: string): void {
    if (this.get(id)?.activeToken)
      throw new Error('Cancel the active scheduled run before removing this schedule.');
    this.db.prepare('DELETE FROM datahub_schedule_alerts WHERE schedule_id=?').run(id);
    this.db.prepare('DELETE FROM datahub_schedules WHERE id=?').run(id);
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
