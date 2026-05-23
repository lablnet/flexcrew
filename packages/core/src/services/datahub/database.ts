import { initializeComparisonSchema } from './comparison/schema.js';
import { createRequire } from 'node:module';
import { loadBetterSqlite3, resolveBetterSqlite3 } from '../session/sqliteLoader.js';
import { applyMigrations as runMigrations } from '../../db/migrator.js';
import { datahubMigrations } from '../../db/migrations/datahub.js';

/** Minimal synchronous SQL port shared by both supported SQLite runtimes. */
export interface DataHubDatabase {
  exec(sql: string): unknown;
  prepare(sql: string): {
    get(...parameters: any[]): any;
    all(...parameters: any[]): any[];
    run(...parameters: any[]): unknown;
  };
  transaction<T, A extends unknown[]>(operation: (...args: A) => T): (...args: A) => T;
  close(): void;
}

/** Serialize the chosen SQLite runtime without passing a live connection across threads. */
export type DataHubDatabaseRuntime = { builtin: true } | { builtin: false; modulePath: string };
/** Use the exact same SQLite implementation in the host and workers; mixing native libraries can corrupt WAL locks. */
export function dataHubDatabaseRuntime(): DataHubDatabaseRuntime {
  try {
    const Database = loadBetterSqlite3();
    const probe = new Database(':memory:');
    probe.close();
    return { builtin: false, modulePath: resolveBetterSqlite3() };
  } catch (error: any) {
    if (!['ERR_DLOPEN_FAILED', 'MODULE_NOT_FOUND'].includes(error.code)) throw error;
    return { builtin: true };
  }
}
/** Open the selected SQLite runtime; automatic fallback is limited to addon availability/ABI failures. */
export function openDataHubDatabase(
  dbPath: string,
  runtime?: DataHubDatabaseRuntime
): DataHubDatabase {
  try {
    if (runtime?.builtin)
      throw Object.assign(new Error('Use builtin SQLite'), { code: 'ERR_DLOPEN_FAILED' });
    const Database =
      runtime && !runtime.builtin
        ? createRequire(import.meta.url)(runtime.modulePath)
        : loadBetterSqlite3();
    return new Database(dbPath);
  } catch (nativeError: any) {
    if (runtime && !runtime.builtin) throw nativeError;
    // pnpm can share a Node-built addon with Electron, whose ABI differs.
    // Node 22 / Electron 39 provide SQLite without an external native addon.
    if (!['ERR_DLOPEN_FAILED', 'MODULE_NOT_FOUND'].includes(nativeError.code)) throw nativeError;
    const { DatabaseSync } = createRequire(import.meta.url)(
      'node:sqlite'
    ) as typeof import('node:sqlite');
    const sqlite = new DatabaseSync(dbPath);
    let transactionId = 0;
    return {
      exec: (sql: string) => sqlite.exec(sql),
      prepare: (sql: string) => sqlite.prepare(sql),
      close: () => sqlite.close(),
      transaction:
        (operation: (...args: any[]) => any) =>
        (...args: any[]) => {
          const savepoint = `datahub_${++transactionId}`;
          sqlite.exec(`SAVEPOINT ${savepoint}`);
          try {
            const result = operation(...args);
            sqlite.exec(`RELEASE SAVEPOINT ${savepoint}`);
            return result;
          } catch (error) {
            sqlite.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
            sqlite.exec(`RELEASE SAVEPOINT ${savepoint}`);
            throw error;
          }
        },
    };
  }
}

/** Create the persistent DataHub tables without changing existing rows. */
export function initializeDataHubSchema(database: DataHubDatabase): void {
  database.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');

  // If datahub_template_versions was dropped manually (e.g. legacy test), ensure version 1 runs
  const tables = database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
  const tableNames = new Set(tables.map((t) => t.name));
  if (!tableNames.has('datahub_template_versions') && tableNames.has('datahub_schema_migrations')) {
    database.prepare('DELETE FROM datahub_schema_migrations WHERE version = 1').run();
  }

  runMigrations(database as any, datahubMigrations, 'datahub_schema_migrations');
}
