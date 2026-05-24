import type { Migration } from '../../migrator.js';

export const v2DatahubComparisonsAndTriggers: Migration = {
  version: 2,
  name: 'datahub_comparisons_and_triggers',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS datahub_run_revisions (
        run_id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL DEFAULT 0
      );

      INSERT OR IGNORE INTO datahub_run_revisions(run_id) SELECT id FROM datahub_runs;

      CREATE TABLE IF NOT EXISTS datahub_comparisons (
        id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL,
        before_run_id TEXT NOT NULL,
        after_run_id TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_comparisons_dataset ON datahub_comparisons(dataset_id);
      CREATE INDEX IF NOT EXISTS idx_comparisons_before ON datahub_comparisons(before_run_id);
      CREATE INDEX IF NOT EXISTS idx_comparisons_after ON datahub_comparisons(after_run_id);

      CREATE TABLE IF NOT EXISTS datahub_comparison_changes (
        comparison_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        position INTEGER NOT NULL,
        data_json TEXT NOT NULL,
        PRIMARY KEY(comparison_id, kind, position)
      );

      CREATE TRIGGER IF NOT EXISTS datahub_comparison_delete AFTER DELETE ON datahub_comparisons BEGIN
        DELETE FROM datahub_comparison_changes WHERE comparison_id = OLD.id;
      END;

      CREATE TRIGGER IF NOT EXISTS datahub_comparison_dataset_delete AFTER DELETE ON datahub_datasets BEGIN
        DELETE FROM datahub_comparisons WHERE dataset_id = OLD.id;
      END;
    `);

    for (const operation of ['INSERT', 'UPDATE', 'DELETE'] as const) {
      const old = operation !== 'INSERT';
      const next = operation !== 'DELETE';
      const ids = [...(old ? ['OLD.run_id'] : []), ...(next ? ['NEW.run_id'] : [])];
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS datahub_comparison_items_${operation.toLowerCase()} AFTER ${operation} ON datahub_items BEGIN
          ${ids
            .map(
              (id) =>
                `INSERT INTO datahub_run_revisions(run_id, revision) VALUES(${id}, 1) ON CONFLICT(run_id) DO UPDATE SET revision = revision + 1; DELETE FROM datahub_comparisons WHERE before_run_id = ${id} OR after_run_id = ${id};`
            )
            .join('\n')}
        END;
      `);
    }

    for (const operation of ['INSERT', 'UPDATE', 'DELETE'] as const) {
      const ids =
        operation === 'INSERT'
          ? ['NEW.id']
          : operation === 'DELETE'
            ? ['OLD.id']
            : ['OLD.id', 'NEW.id'];
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS datahub_comparison_runs_${operation.toLowerCase()} AFTER ${operation} ON datahub_runs BEGIN
          ${ids
            .map(
              (id) =>
                `INSERT INTO datahub_run_revisions(run_id, revision) VALUES(${id}, 1) ON CONFLICT(run_id) DO UPDATE SET revision = revision + 1; DELETE FROM datahub_comparisons WHERE before_run_id = ${id} OR after_run_id = ${id};`
            )
            .join('\n')}
        END;
      `);
    }
  },
};

