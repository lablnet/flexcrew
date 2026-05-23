import type { ScheduledTask, ScheduleRun } from '../../types/schedule.js';
import type { SqliteDatabase } from '../session/sqliteLoader.js';
import { TableRepository } from '../../db/orm.js';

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

function getScheduleRepo(db: SqliteDatabase) {
  return new TableRepository<ScheduleRow>(db as any, 'schedules');
}

function getScheduleRunRepo(db: SqliteDatabase) {
  return new TableRepository<ScheduleRunRow>(db as any, 'schedule_runs');
}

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
  const repo = getScheduleRepo(db);
  const rows = repo.find({ orderBy: 'updated_at DESC, created_at DESC' });
  return rows.map(rowToTask);
}

export function saveScheduleSqlite(db: SqliteDatabase, task: ScheduledTask): void {
  const normalized = normalizeTask(task);
  const now = new Date().toISOString();
  const repo = getScheduleRepo(db);
  repo.upsert(
    {
      id: normalized.id,
      name: normalized.name,
      description: normalized.description ?? null,
      prompt: normalized.prompt,
      frequency: normalized.frequency,
      cron: normalized.cron,
      agent_mode: normalized.agentMode,
      enabled: normalized.enabled ? 1 : 0,
      cowork_project_id: normalized.coworkProjectId ?? null,
      work_dir: normalized.workDir ?? null,
      permission_mode: normalized.permissionMode ?? null,
      created_with: normalized.createdWith ?? null,
      created_at: normalized.createdAt,
      updated_at: normalized.updatedAt ?? now,
      last_run_at: normalized.lastRunAt ?? null,
      last_run_status: normalized.lastRunStatus ?? null,
      last_run_summary: normalized.lastRunSummary ?? null,
      last_run_duration_ms: normalized.lastRunDurationMs ?? null,
    },
    'id'
  );
}

export function deleteScheduleSqlite(db: SqliteDatabase, id: string): boolean {
  const repo = getScheduleRepo(db);
  return repo.deleteById(id);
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
  const repo = getScheduleRepo(db);
  const existing = repo.findById(id);
  if (!existing) return null;

  repo.update(
    { id },
    {
      last_run_at: run.lastRunAt,
      last_run_status: run.lastRunStatus ?? null,
      last_run_summary: run.lastRunSummary ?? null,
      last_run_duration_ms: run.lastRunDurationMs ?? null,
      updated_at: new Date().toISOString(),
    }
  );

  const row = repo.findById(id);
  return row ? rowToTask(row) : null;
}

export function listScheduleRunsSqlite(db: SqliteDatabase, scheduleId: string): ScheduleRun[] {
  const repo = getScheduleRunRepo(db);
  const rows = repo.find({ where: { schedule_id: scheduleId }, orderBy: 'started_at DESC' });
  return rows.map(rowToRun);
}

export function appendScheduleRunSqlite(db: SqliteDatabase, run: ScheduleRun): ScheduleRun {
  const repo = getScheduleRunRepo(db);
  repo.upsert(
    {
      id: run.id,
      schedule_id: run.scheduleId,
      started_at: run.startedAt,
      finished_at: run.finishedAt ?? null,
      status: run.status,
      prompt: run.prompt,
      output: run.output ?? null,
      error: run.error ?? null,
      duration_ms: run.durationMs ?? null,
      session_name: run.sessionName ?? null,
    },
    'id'
  );
  return run;
}

export function updateScheduleRunRecordSqlite(
  db: SqliteDatabase,
  scheduleId: string,
  runId: string,
  patch: Partial<ScheduleRun>
): ScheduleRun | null {
  const repo = getScheduleRunRepo(db);
  const existing = repo.findOne({ id: runId, schedule_id: scheduleId });
  if (!existing) return null;

  const updated: ScheduleRun = {
    ...rowToRun(existing),
    ...patch,
    id: runId,
    scheduleId,
  };

  repo.update(
    { id: runId, schedule_id: scheduleId },
    {
      finished_at: updated.finishedAt ?? null,
      status: updated.status,
      output: updated.output ?? null,
      error: updated.error ?? null,
      duration_ms: updated.durationMs ?? null,
      session_name: updated.sessionName ?? null,
    }
  );

  return updated;
}

export function findScheduleRunSqlite(
  db: SqliteDatabase,
  scheduleId: string,
  runId: string
): ScheduleRun | null {
  const repo = getScheduleRunRepo(db);
  const row = repo.findOne({ id: runId, schedule_id: scheduleId });
  return row ? rowToRun(row) : null;
}