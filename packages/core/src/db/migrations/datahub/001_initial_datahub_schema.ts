import type { Migration } from '../../migrator.js';

export const v1InitialDatahubSchema: Migration = {
  version: 1,
  name: 'initial_datahub_schema',
  up(db) {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS datahub_schedules (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL UNIQUE,
        data_json TEXT NOT NULL,
        active_token TEXT,
        last_slot TEXT
      );

      CREATE TABLE IF NOT EXISTS datahub_schedule_alerts (
        id TEXT PRIMARY KEY,
        schedule_id TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read_at TEXT,
        dedupe_key TEXT NOT NULL UNIQUE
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
        updated_at TEXT NOT NULL,
        quality_json TEXT,
        transforms_json TEXT
      );

      CREATE TABLE IF NOT EXISTS datahub_template_versions (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        reason TEXT NOT NULL,
        UNIQUE(template_id, version)
      );

      CREATE TABLE IF NOT EXISTS datahub_template_reviews (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        base_revision TEXT NOT NULL,
        candidate_json TEXT NOT NULL,
        records_json TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL,
        resolved_at TEXT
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
        completed_at TEXT,
        template_version INTEGER,
        quality_report_json TEXT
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
      CREATE INDEX IF NOT EXISTS idx_datahub_items_snapshot ON datahub_items(dataset_id, run_id);
    `);

    // Backward compatibility for existing databases upgraded across intermediate revisions
    const columns = db.prepare('PRAGMA table_info(datahub_runs)').all();
    if (!columns.some((c: any) => c.name === 'template_version')) {
      db.exec('ALTER TABLE datahub_runs ADD COLUMN template_version INTEGER');
    }
    if (!columns.some((c: any) => c.name === 'quality_report_json')) {
      db.exec('ALTER TABLE datahub_runs ADD COLUMN quality_report_json TEXT');
    }

    const templateCols = db.prepare('PRAGMA table_info(datahub_templates)').all();
    if (!templateCols.some((c: any) => c.name === 'quality_json')) {
      db.exec('ALTER TABLE datahub_templates ADD COLUMN quality_json TEXT');
    }
    if (!templateCols.some((c: any) => c.name === 'transforms_json')) {
      db.exec('ALTER TABLE datahub_templates ADD COLUMN transforms_json TEXT');
    }
  },
};

