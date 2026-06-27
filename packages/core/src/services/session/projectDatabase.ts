import * as path from 'path';
import { closeAll } from '../../utils/closeAll.js';
import { getFlexCrewDbPath } from '../../paths/flexcrewPaths.js';
import { isSqliteAvailable, openFlexCrewDatabase } from '../../db/sqliteDatabase.js';
import type { SqliteDatabase } from '../../db/sqliteLoader.js';

const cache = new Map<string, SqliteDatabase>();

/** Cached SQLite connection for a project store root (shared across stores). */
export function getProjectDatabase(projectRoot: string): SqliteDatabase | null {
  if (!isSqliteAvailable()) return null;

  const key = path.resolve(projectRoot);
  const existing = cache.get(key);
  if (existing) return existing;

  try {
    const db = openFlexCrewDatabase(getFlexCrewDbPath(key));
    cache.set(key, db);
    return db;
  } catch {
    return null;
  }
}

/**
 * Close every cached connection. Needed before deleting store folders on Windows, where an
 * open SQLite file cannot be removed (EBUSY); also safe to call on shutdown.
 */
export function closeAllProjectDatabases(): void {
  const connections = [...cache.values()];
  cache.clear();
  closeAll(connections);
}

export function closeProjectDatabase(projectRoot: string): void {
  const key = path.resolve(projectRoot);
  const db = cache.get(key);
  if (db) {
    db.close();
    cache.delete(key);
  }
}