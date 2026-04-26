import * as fs from 'fs';
import * as path from 'path';
import { INITIAL_SCHEMA_SQL, MIGRATION_V2_SQL, SCHEMA_VERSION } from './sqliteSchema.js';
import { loadBetterSqlite3, type SqliteDatabase } from './sqliteLoader.js';

let sqliteProbe: boolean | null = null;

/** Whether the native SQLite driver loaded successfully. */
export function isSqliteAvailable(): boolean {
  if (sqliteProbe !== null) return sqliteProbe;
  try {
    loadBetterSqlite3();
    sqliteProbe = true;
  } catch {
    sqliteProbe = false;
  }
  return sqliteProbe;
}

/**
 * Open (or create) the per-project AgentBuild SQLite database.
 * Location: ~/.agentbuild/projects/<slug>/agentbuild.db
 */
export function openAgentbuildDatabase(dbPath: string): SqliteDatabase {
  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });

  try {
    const Database = loadBetterSqlite3();
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('foreign_keys = ON');
    applyMigrations(db);
    return db;
  } catch (err) {
    sqliteProbe = false;
    throw err;
  }
}

function applyMigrations(db: SqliteDatabase): void {
  db.exec(INITIAL_SCHEMA_SQL);

  const row = db
    .prepare('SELECT MAX(version) AS version FROM schema_migrations')
    .get() as { version: number | null } | undefined;

  const current = row?.version ?? 0;
  if (current >= SCHEMA_VERSION) return;

  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)'
  );

  for (let v = current + 1; v <= SCHEMA_VERSION; v++) {
    if (v === 2) {
      db.exec(MIGRATION_V2_SQL);
    }
    insert.run(v, now);
  }
}