import type { Migration } from '../../migrator.js';

export const v2SchedulesAndRuns: Migration = {
  version: 2,
  name: 'schedules_and_runs',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        prompt TEXT NOT NULL,
        frequency TEXT NOT NULL DEFAULT 'manual',
        cron TEXT NOT NULL DEFAULT '',
        agent_mode TEXT NOT NULL DEFAULT 'cowork',
        enabled INTEGER NOT NULL DEFAULT 1,
        cowork_project_id TEXT,
        work_dir TEXT,
        permission_mode TEXT,
        created_with TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT,
        last_run_at TEXT,
        last_run_status TEXT,
        last_run_summary TEXT,
        last_run_duration_ms INTEGER
      );

      CREATE TABLE IF NOT EXISTS schedule_runs (
        id TEXT PRIMARY KEY,
        schedule_id TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL,
        prompt TEXT NOT NULL,
        output TEXT,
        error TEXT,
        duration_ms INTEGER,
        session_name TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_schedules_enabled ON schedules(enabled);
      CREATE INDEX IF NOT EXISTS idx_schedules_updated ON schedules(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_schedule_runs_schedule ON schedule_runs(schedule_id, started_at DESC);
    `);
  },
};

