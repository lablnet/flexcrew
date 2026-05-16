import { initializeComparisonSchema } from './comparison/schema.js';
import { createRequire } from 'node:module';
import { loadBetterSqlite3, resolveBetterSqlite3 } from '../session/sqliteLoader.js';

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
  // Initialize tables
  database.exec(`
        CREATE TABLE IF NOT EXISTS datahub_schedules (
          id TEXT PRIMARY KEY, template_id TEXT NOT NULL UNIQUE, data_json TEXT NOT NULL,
          active_token TEXT, last_slot TEXT
        );
        CREATE TABLE IF NOT EXISTS datahub_schedule_alerts (
          id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL, data_json TEXT NOT NULL,
          created_at TEXT NOT NULL, read_at TEXT, dedupe_key TEXT NOT NULL UNIQUE
        );
        CREATE INDEX IF NOT EXISTS idx_datahub_schedule_alerts_schedule ON datahub_schedule_alerts(schedule_id);
        CREATE TABLE IF NOT EXISTS datahub_templates (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          source_url TEXT NOT NULL,
          templates_json TEXT NOT NULL,
          schema_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS datahub_template_versions (
          id TEXT PRIMARY KEY, template_id TEXT NOT NULL, version INTEGER NOT NULL,
          snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, reason TEXT NOT NULL,
          UNIQUE(template_id, version)
        );
        CREATE TABLE IF NOT EXISTS datahub_template_reviews (
          id TEXT PRIMARY KEY, template_id TEXT NOT NULL, base_revision TEXT NOT NULL,
          candidate_json TEXT NOT NULL, records_json TEXT NOT NULL, row_count INTEGER NOT NULL,
          created_at TEXT NOT NULL, status TEXT NOT NULL, resolved_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_datahub_template_reviews ON datahub_template_reviews(template_id);
        CREATE TABLE IF NOT EXISTS datahub_datasets (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          template_id TEXT,
          source_url TEXT,
          schema_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS datahub_runs (
          id TEXT PRIMARY KEY,
          dataset_id TEXT NOT NULL,
          template_id TEXT,
          status TEXT NOT NULL,
          row_count INTEGER DEFAULT 0,
          duration_ms INTEGER,
          summary TEXT,
          error TEXT,
          created_at TEXT NOT NULL,
          completed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS datahub_items (
          id TEXT PRIMARY KEY,
          dataset_id TEXT NOT NULL,
          run_id TEXT NOT NULL,
          data_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_datahub_items_dataset ON datahub_items(dataset_id);
        CREATE INDEX IF NOT EXISTS idx_datahub_items_run ON datahub_items(run_id);
      `);
  const columns = database.prepare('PRAGMA table_info(datahub_runs)').all();
  if (!columns.some((column) => column.name === 'template_version'))
    database.exec('ALTER TABLE datahub_runs ADD COLUMN template_version INTEGER');
  const templateColumns = database.prepare('PRAGMA table_info(datahub_templates)').all();
  if (!templateColumns.some((column) => column.name === 'quality_json'))
    database.exec('ALTER TABLE datahub_templates ADD COLUMN quality_json TEXT');
  if (!templateColumns.some((column) => column.name === 'transforms_json'))
    database.exec('ALTER TABLE datahub_templates ADD COLUMN transforms_json TEXT');
  if (!columns.some((column) => column.name === 'quality_report_json'))
    database.exec('ALTER TABLE datahub_runs ADD COLUMN quality_report_json TEXT');
  initializeComparisonSchema(database);
}
