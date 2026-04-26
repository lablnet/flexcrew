import type { ScheduledTask, ScheduleRun } from '../../types/schedule.js';
import type { SqliteDatabase } from '../session/sqliteLoader.js';

type ScheduleRow = {
  id: string;
  name: string;
  description: string | null;
  prompt: string;
  frequency: string;
  cron: string;
  agent_mode: string;
  enabled: number;
  cowork_project_id: string | null;
  work_dir: string | null;
  permission_mode: string | null;
  created_with: string | null;
  created_at: string;
  updated_at: string | null;
  last_run_at: string | null;
  last_run_status: string | null;
  last_run_summary: string | null;
  last_run_duration_ms: number | null;
};

type ScheduleRunRow = {
  id: string;
  schedule_id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  prompt: string;
  output: string | null;
  error: string | null;
  duration_ms: number | null;
  session_name: string | null;
};

export function normalizeTask(raw: Partial<ScheduledTask>): ScheduledTask {
  const now = new Date().toISOString();
  return {
    id: raw.id ?? `sched-${Date.now()}`,
    name: raw.name ?? 'Untitled',
    description: raw.description,
    prompt: raw.prompt ?? '',
    frequency: raw.frequency ?? (raw.cron ? 'custom' : 'manual'),
    cron: raw.cron ?? '',
    agentMode: raw.agentMode ?? 'cowork',
    enabled: raw.enabled ?? Boolean(raw.cron),
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt,
    coworkProjectId: raw.coworkProjectId,
    workDir: raw.workDir,
    permissionMode: raw.permissionMode,
    createdWith: raw.createdWith,
    lastRunAt: raw.lastRunAt,
    lastRunStatus: raw.lastRunStatus,
    lastRunSummary: raw.lastRunSummary,
    lastRunDurationMs: raw.lastRunDurationMs,
  };
}

function rowToTask(row: ScheduleRow): ScheduledTask {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    prompt: row.prompt,
    frequency: row.frequency as ScheduledTask['frequency'],
    cron: row.cron,
    agentMode: row.agent_mode as ScheduledTask['agentMode'],
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    coworkProjectId: row.cowork_project_id ?? undefined,
    workDir: row.work_dir ?? undefined,
    permissionMode: row.permission_mode as ScheduledTask['permissionMode'],
    createdWith: row.created_with as ScheduledTask['createdWith'],
    lastRunAt: row.last_run_at ?? undefined,
    lastRunStatus: row.last_run_status as ScheduledTask['lastRunStatus'],
    lastRunSummary: row.last_run_summary ?? undefined,
    lastRunDurationMs: row.last_run_duration_ms ?? undefined,
  };
}

function rowToRun(row: ScheduleRunRow): ScheduleRun {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at ?? undefined,
    status: row.status as ScheduleRun['status'],
    prompt: row.prompt,
    output: row.output ?? undefined,
    error: row.error ?? undefined,
    durationMs: row.duration_ms ?? undefined,
    sessionName: row.session_name ?? undefined,
  };
}

const UPSERT_SCHEDULE = `
  INSERT INTO schedules (
    id, name, description, prompt, frequency, cron, agent_mode, enabled,
    cowork_project_id, work_dir, permission_mode, created_with,
    created_at, updated_at, last_run_at, last_run_status, last_run_summary, last_run_duration_ms
  ) VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  )
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    description = excluded.description,
    prompt = excluded.prompt,
    frequency = excluded.frequency,
    cron = excluded.cron,
    agent_mode = excluded.agent_mode,
    enabled = excluded.enabled,
    cowork_project_id = excluded.cowork_project_id,
    work_dir = excluded.work_dir,
    permission_mode = excluded.permission_mode,
    created_with = excluded.created_with,
    updated_at = excluded.updated_at,
    last_run_at = excluded.last_run_at,
    last_run_status = excluded.last_run_status,
    last_run_summary = excluded.last_run_summary,
    last_run_duration_ms = excluded.last_run_duration_ms
`;

export function listSchedulesSqlite(db: SqliteDatabase): ScheduledTask[] {
  const rows = db.prepare('SELECT * FROM schedules ORDER BY updated_at DESC, created_at DESC').all() as ScheduleRow[];
  return rows.map(rowToTask);
}

export function saveScheduleSqlite(db: SqliteDatabase, task: ScheduledTask): void {
  const normalized = normalizeTask(task);
  const now = new Date().toISOString();
  db.prepare(UPSERT_SCHEDULE).run(
    normalized.id,
    normalized.name,
    normalized.description ?? null,
    normalized.prompt,
    normalized.frequency,
    normalized.cron,
    normalized.agentMode,
    normalized.enabled ? 1 : 0,
    normalized.coworkProjectId ?? null,
    normalized.workDir ?? null,
    normalized.permissionMode ?? null,
    normalized.createdWith ?? null,
    normalized.createdAt,
    normalized.updatedAt ?? now,
    normalized.lastRunAt ?? null,
    normalized.lastRunStatus ?? null,
    normalized.lastRunSummary ?? null,
    normalized.lastRunDurationMs ?? null
  );
}

export function deleteScheduleSqlite(db: SqliteDatabase, id: string): boolean {
  const result = db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  return result.changes > 0;
}

export function updateScheduleRunMetaSqlite(
  db: SqliteDatabase,
  id: string,
  run: {
    lastRunAt: string;
    lastRunStatus: ScheduledTask['lastRunStatus'];
    lastRunSummary?: string;
    lastRunDurationMs?: number;
  }
): ScheduledTask | null {
  const existing = db.prepare('SELECT id FROM schedules WHERE id = ?').get(id);
  if (!existing) return null;

  db.prepare(`
    UPDATE schedules SET
      last_run_at = ?,
      last_run_status = ?,
      last_run_summary = ?,
      last_run_duration_ms = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    run.lastRunAt,
    run.lastRunStatus ?? null,
    run.lastRunSummary ?? null,
    run.lastRunDurationMs ?? null,
    new Date().toISOString(),
    id
  );

  const row = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as ScheduleRow;
  return row ? rowToTask(row) : null;
}

export function listScheduleRunsSqlite(db: SqliteDatabase, scheduleId: string): ScheduleRun[] {
  const rows = db
    .prepare('SELECT * FROM schedule_runs WHERE schedule_id = ? ORDER BY started_at DESC')
    .all(scheduleId) as ScheduleRunRow[];
  return rows.map(rowToRun);
}

export function appendScheduleRunSqlite(db: SqliteDatabase, run: ScheduleRun): ScheduleRun {
  db.prepare(`
    INSERT INTO schedule_runs (
      id, schedule_id, started_at, finished_at, status, prompt,
      output, error, duration_ms, session_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      finished_at = excluded.finished_at,
      status = excluded.status,
      output = excluded.output,
      error = excluded.error,
      duration_ms = excluded.duration_ms,
      session_name = excluded.session_name
  `).run(
    run.id,
    run.scheduleId,
    run.startedAt,
    run.finishedAt ?? null,
    run.status,
    run.prompt,
    run.output ?? null,
    run.error ?? null,
    run.durationMs ?? null,
    run.sessionName ?? null
  );
  return run;
}

export function updateScheduleRunRecordSqlite(
  db: SqliteDatabase,
  scheduleId: string,
  runId: string,
  patch: Partial<ScheduleRun>
): ScheduleRun | null {
  const existing = db
    .prepare('SELECT * FROM schedule_runs WHERE id = ? AND schedule_id = ?')
    .get(runId, scheduleId) as ScheduleRunRow | undefined;
  if (!existing) return null;

  const updated: ScheduleRun = {
    ...rowToRun(existing),
    ...patch,
    id: runId,
    scheduleId,
  };

  db.prepare(`
    UPDATE schedule_runs SET
      finished_at = ?,
      status = ?,
      output = ?,
      error = ?,
      duration_ms = ?,
      session_name = ?
    WHERE id = ? AND schedule_id = ?
  `).run(
    updated.finishedAt ?? null,
    updated.status,
    updated.output ?? null,
    updated.error ?? null,
    updated.durationMs ?? null,
    updated.sessionName ?? null,
    runId,
    scheduleId
  );

  return updated;
}

export function findScheduleRunSqlite(
  db: SqliteDatabase,
  scheduleId: string,
  runId: string
): ScheduleRun | null {
  const row = db
    .prepare('SELECT * FROM schedule_runs WHERE id = ? AND schedule_id = ?')
    .get(runId, scheduleId) as ScheduleRunRow | undefined;
  return row ? rowToRun(row) : null;
}