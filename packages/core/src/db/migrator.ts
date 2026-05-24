export interface Migration {
  version: number;
  name: string;
  up(db: DatabaseConnection): void;
}

export interface DatabaseConnection {
  exec(sql: string): unknown;
  prepare(sql: string): {
    get(...parameters: any[]): any;
    all(...parameters: any[]): any[];
    run(...parameters: any[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  };
  transaction?<T, A extends unknown[]>(operation: (...args: A) => T): (...args: A) => T;
  close?(): void;
}

export function applyMigrations(
  db: DatabaseConnection,
  migrations: Migration[],
  tableName: string = 'schema_migrations'
): void {
  // 1. Ensure migration tracking table exists with (version, applied_at)
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${tableName} (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  // 2. Read existing versions applied
  const rows = db.prepare(`SELECT version FROM ${tableName}`).all() as { version: number }[];
  const appliedVersions = new Set(rows.map((r) => r.version));

  // 3. Sort migrations by version
  const sorted = [...migrations].sort((a, b) => a.version - b.version);

  const insert = db.prepare(`
    INSERT OR IGNORE INTO ${tableName} (version, applied_at) VALUES (?, ?)
  `);

  for (const m of sorted) {
    if (!appliedVersions.has(m.version)) {
      m.up(db);
      insert.run(m.version, new Date().toISOString());
      appliedVersions.add(m.version);
    }
  }
}
