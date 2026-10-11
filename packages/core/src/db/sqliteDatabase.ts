import * as fs from 'fs';
import * as path from 'path';
import { loadBetterSqlite3, type SqliteDatabase } from './sqliteLoader.js';
import { applyMigrations as runMigrations } from './migrator.js';
import { projectMigrations } from './migrations/project.js';

let sqliteProbe: boolean | null = null;

/** Whether the native SQLite driver can actually open a database in this runtime. */
export function isSqliteAvailable(): boolean {
  if (sqliteProbe !== null) return sqliteProbe;
  try {
    const Database = loadBetterSqlite3();
    const db = new Database(':memory:');
    db.close();
    sqliteProbe = true;
  } catch {
    sqliteProbe = false;
  }
  return sqliteProbe;
}

/**
 * Open (or create) the per-project FlexCrew SQLite database.
 * Location: ~/.flexcrew/projects/<slug>/flexcrew.db
 */
export function openFlexCrewDatabase(dbPath: string): SqliteDatabase {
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
  runMigrations(db as any, projectMigrations, 'schema_migrations');
}