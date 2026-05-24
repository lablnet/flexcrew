import type { DataHubDatabase } from '../database.js';
import type {
  ComparisonProgress,
  ComparisonKind,
  ChangedRecord,
} from '../../../types/datahubComparison.js';
import { canonicalRecordValue, recordIdentity, recordValuesEqual } from './values.js';
import {
  comparisonId,
  sourceRevisions,
  pruneComparisons,
  readComparisonPage,
  getComparisonRepo,
  getComparisonChangeRepo,
  type ComparisonSettings,
  type ComparisonMetadata,
} from './cache.js';
const BATCH = 500;
/** Build a disk-backed identity index in bounded batches, then atomically publish indexed differences. Run only in a worker. */
export function computeComparison(
  db: DataHubDatabase,
  input: ComparisonSettings,
  check: () => void,
  progress: (event: ComparisonProgress) => void
) {
  const id = comparisonId(input);
  let revisions: number[] = [];
  const metadata: ComparisonMetadata = {
    counts: { added: 0, removed: 0, updated: 0 },
    beforeCount: 0,
    afterCount: 0,
  };
  db.exec(
    'PRAGMA temp_store=FILE; PRAGMA cache_size=-8192; DROP TABLE IF EXISTS temp.comparison_identity; CREATE TEMP TABLE comparison_identity(position INTEGER PRIMARY KEY,side INTEGER NOT NULL,identity TEXT NOT NULL,data_json TEXT NOT NULL,canonical TEXT NOT NULL,UNIQUE(side,identity)); CREATE INDEX temp.comparison_side_position ON comparison_identity(side,position);'
  );
  const insert = db.prepare(
    'INSERT INTO comparison_identity(side,identity,data_json,canonical) VALUES(?,?,?,?)'
  );
  const duplicate = db.prepare('SELECT 1 FROM comparison_identity WHERE side=? AND identity=?');
  try {
    // WAL snapshot reads allow extraction/deletion to continue on other connections while records are indexed.
    db.transaction(() => {
      revisions = sourceRevisions(db, input);
      check();
      for (const [side, runId] of [input.beforeRunId, input.afterRunId].entries()) {
        const total = db
          .prepare('SELECT COUNT(*) AS count FROM datahub_items WHERE dataset_id=? AND run_id=?')
          .get(input.datasetId, runId).count;
        let cursor = 0,
          count = 0;
        while (true) {
          check();
          const batch = db
            .prepare(
              'SELECT rowid,data_json FROM datahub_items WHERE dataset_id=? AND run_id=? AND rowid>? ORDER BY rowid LIMIT ?'
            )
            .all(input.datasetId, runId, cursor, BATCH);
          if (!batch.length) break;
          for (const row of batch) {
            check();
            const data = JSON.parse(row.data_json);
            const identity = recordIdentity(data, input.keyField);
            if (duplicate.get(side, identity))
              throw new Error(
                `“${input.keyField}” contains duplicate identities. Choose a unique field.`
              );
            insert.run(side, identity, row.data_json, canonicalRecordValue(data));
            cursor = row.rowid;
            count++;
          }
          progress({ phase: 'reading', processed: count, total });
        }
        if (side === 0) metadata.beforeCount = count;
        else metadata.afterCount = count;
      }
    })();
    check();
    progress({
      phase: 'comparing',
      processed: 0,
      total: metadata.beforeCount + metadata.afterCount,
    });
    // Recheck revisions after the read snapshot closes, under the same write transaction that publishes the cache.
    db.transaction(() => {
      const now = sourceRevisions(db, input);
      if (now.some((value, i) => value !== revisions[i]))
        throw new Error('Source records changed during comparison. Please retry.');
      check();
      const comparisonRepo = getComparisonRepo(db);
      comparisonRepo.deleteById(id);
      const write = db.prepare(
        'INSERT INTO datahub_comparison_changes(comparison_id,kind,position,data_json) VALUES(?,?,?,?)'
      );
      const queries: Record<ComparisonKind, string> = {
        added:
          'SELECT a.position AS rowid,a.data_json FROM comparison_identity a LEFT JOIN comparison_identity b ON b.side=0 AND b.identity=a.identity WHERE a.side=1 AND b.identity IS NULL AND a.position>? ORDER BY a.position LIMIT ?',
        removed:
          'SELECT a.position AS rowid,a.data_json FROM comparison_identity a LEFT JOIN comparison_identity b ON b.side=1 AND b.identity=a.identity WHERE a.side=0 AND b.identity IS NULL AND a.position>? ORDER BY a.position LIMIT ?',
        updated:
          'SELECT a.position AS rowid,a.data_json,b.data_json AS before_json FROM comparison_identity a JOIN comparison_identity b ON b.side=0 AND b.identity=a.identity WHERE a.side=1 AND a.canonical<>b.canonical AND a.position>? ORDER BY a.position LIMIT ?',
      };
      for (const kind of ['added', 'removed', 'updated'] as const) {
        let cursor = 0;
        const query = db.prepare(queries[kind]);
        while (true) {
          check();
          const batch = query.all(cursor, BATCH);
          if (!batch.length) break;
          for (const row of batch) {
            check();
            let data = JSON.parse(row.data_json);
            if (kind === 'updated') {
              const before = JSON.parse(row.before_json),
                after = data;
              data = {
                key: String(after[input.keyField]),
                before,
                after,
                changedFields: [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
                  (field) =>
                    Object.hasOwn(before, field) !== Object.hasOwn(after, field) ||
                    !recordValuesEqual(before[field], after[field])
                ),
              } satisfies ChangedRecord;
            }
            write.run(id, kind, metadata.counts[kind]++, JSON.stringify(data));
            cursor = row.rowid;
          }
          progress({
            phase: 'saving',
            processed: Object.values(metadata.counts).reduce((a, b) => a + b, 0),
            total: metadata.beforeCount + metadata.afterCount,
          });
        }
      }
      check();
      comparisonRepo.insert({
        id,
        dataset_id: input.datasetId,
        before_run_id: input.beforeRunId,
        after_run_id: input.afterRunId,
        metadata_json: JSON.stringify(metadata),
        created_at: Date.now(),
      });
      pruneComparisons(db);
      check();
    })();
    return readComparisonPage(db, input, false)!;
  } finally {
    db.exec('DROP TABLE IF EXISTS temp.comparison_identity');
  }
}
