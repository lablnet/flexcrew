import { createRequire } from 'node:module';
import type BetterSqlite3 from 'better-sqlite3';

/**
 * Load better-sqlite3 via createRequire so it works in ESM contexts
 * (Electron main, bundled output) without relying on CJS __filename globals.
 */
const require = createRequire(import.meta.url);

let cached: typeof BetterSqlite3 | null = null;

export function loadBetterSqlite3(): typeof BetterSqlite3 {
  if (!cached) {
    cached = require('better-sqlite3') as typeof BetterSqlite3;
  }
  return cached;
}

export type SqliteDatabase = BetterSqlite3.Database;
/** Resolve the exact native package so worker threads use the same SQLite library as the host. */
export function resolveBetterSqlite3(): string {
  return require.resolve('better-sqlite3');
}
