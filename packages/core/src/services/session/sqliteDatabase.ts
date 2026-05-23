import * as fs from 'fs';
import * as path from 'path';
import { SCHEMA_VERSION } from './sqliteSchema.js';
import { loadBetterSqlite3, type SqliteDatabase } from './sqliteLoader.js';
import { applyMigrations as runMigrations } from '../../db/migrator.js';
import { projectMigrations } from '../../db/migrations/project.js';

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