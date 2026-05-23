import type { Migration } from '../migrator.js';

export const projectMigrations: Migration[] = [
  {
    version: 1,
    name: 'initial_project_schema',
    up(db) {
      db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          mode TEXT NOT NULL DEFAULT 'build',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          message_count INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          seq INTEGER NOT NULL,
          type TEXT NOT NULL,
          content_json TEXT NOT NULL,
          name TEXT,
          tool_calls_json TEXT,
          tool_call_id TEXT,
          additional_kwargs_json TEXT,
          created_at TEXT NOT NULL,
          UNIQUE(session_id, seq)
        );

        CREATE TABLE IF NOT EXISTS store_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cowork_projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          workspace_path TEXT,
          instructions TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          data_json TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_messages_session_seq ON messages(session_id, seq);
        CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_sessions_mode ON sessions(mode);
      `);
    },
  },
  {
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
  },
];
