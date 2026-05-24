import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DataHubDatabase } from '../database.js';
import type { RunComparisonResult, ComparisonKind, ChangedRecord } from '../../../types/datahubComparison.js';
import { TableRepository } from '../../../db/orm.js';
export const COMPARISON_PAGE_SIZE = 50;
export const COMPARISON_VERSION = 1;
export const RunComparisonSchema = z.object({
  datasetId: z.string().min(1).max(200),
  beforeRunId: z.string().min(1).max(200),
  afterRunId: z.string().min(1).max(200),
  keyField: z.string().trim().min(1).max(200),
  offset: z.number().int().min(0).max(2147483547).default(0),
  kind: z.enum(['added', 'removed', 'updated']).default('updated'),
});
export type ComparisonSettings = z.infer<typeof RunComparisonSchema>;
export type ComparisonMetadata = {
  counts: Record<ComparisonKind, number>;
  beforeCount: number;
  afterCount: number;
};

export interface DatahubComparisonRow {
  id: string;
  dataset_id: string;
  before_run_id: string;
  after_run_id: string;
  metadata_json: string;
  created_at: number;
}

export interface DatahubComparisonChangeRow {
  comparison_id: string;
  kind: ComparisonKind;
  position: number;
  data_json: string;
}

export function getComparisonRepo(db: DataHubDatabase): TableRepository<DatahubComparisonRow> {
  return new TableRepository<DatahubComparisonRow>(db, 'datahub_comparisons');
}

export function getComparisonChangeRepo(db: DataHubDatabase): TableRepository<DatahubComparisonChangeRow> {
  return new TableRepository<DatahubComparisonChangeRow>(db, 'datahub_comparison_changes');
}
/** Direction, identity, dataset and algorithm version all define the reusable comparison. */
export function comparisonId(input: ComparisonSettings): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        COMPARISON_VERSION,
        input.datasetId,
        input.beforeRunId,
        input.afterRunId,
        input.keyField,
      ])
    )
    .digest('hex');
}
/** Verify run ownership/status on every request, including cached reads. */
export function sourceRevisions(db: DataHubDatabase, input: ComparisonSettings): number[] {
  if (input.beforeRunId === input.afterRunId) throw new Error('Choose two different runs.');
  const datasetRepo = new TableRepository<{ id: string }>(db, 'datahub_datasets');
  if (!datasetRepo.findById(input.datasetId))
    throw new Error('Dataset not found.');
  return [input.beforeRunId, input.afterRunId].map((id) => {
    const row = db
      .prepare(
        'SELECT r.status,r.dataset_id,v.revision FROM datahub_runs r LEFT JOIN datahub_run_revisions v ON v.run_id=r.id WHERE r.id=?'
      )
      .get(id);
    if (!row || row.status !== 'completed' || row.dataset_id !== input.datasetId)
      throw new Error('Choose completed runs belonging to this dataset.');
    return row.revision ?? 0;
  });
}
/** Fetch one indexed category page; no source records are reread on a cache hit. */
export function readComparisonPage(
  db: DataHubDatabase,
  input: ComparisonSettings,
  cacheHit: boolean
): RunComparisonResult | null {
  const id = comparisonId(input);
  const comparisonRepo = getComparisonRepo(db);
  const comparison = comparisonRepo.findById(id);
  if (!comparison || comparison.created_at < Date.now() - 30 * 86400000) return null;
  const metadata = JSON.parse(comparison.metadata_json) as ComparisonMetadata;
  const changeRepo = getComparisonChangeRepo(db);
  const records = changeRepo
    .find({
      where: {
        comparison_id: id,
        kind: input.kind,
        position: { $gte: input.offset },
      },
      orderBy: 'position',
      limit: COMPARISON_PAGE_SIZE,
    })
    .map((row) => JSON.parse(row.data_json));
  return {
    ...metadata,
    comparisonId: id,
    cacheHit,
    kind: input.kind,
    offset: input.offset,
    limit: COMPARISON_PAGE_SIZE,
    added: input.kind === 'added' ? records : [],
    removed: input.kind === 'removed' ? records : [],
    updated: input.kind === 'updated' ? records : [],
  };
}
/** Remove expired/least-recently-created cache entries; source datasets and runs are never affected. */
export function pruneComparisons(db: DataHubDatabase, now = Date.now()): void {
  db.prepare('DELETE FROM datahub_comparisons WHERE created_at<?').run(now - 30 * 86400000);
  db.exec(
    'DELETE FROM datahub_comparisons WHERE id IN (SELECT id FROM datahub_comparisons ORDER BY created_at DESC,rowid DESC LIMIT -1 OFFSET 100)'
  );
}
/** Fetch all indexed changes for export; returns all categories unless kind is specified. */
export function readAllComparisonChanges(
  db: DataHubDatabase,
  id: string,
  filterKind?: ComparisonKind
): {
  metadata: ComparisonMetadata | null;
  added: Array<Record<string, unknown>>;
  removed: Array<Record<string, unknown>>;
  updated: ChangedRecord[];
} {
  const comparisonRepo = getComparisonRepo(db);
  const row = comparisonRepo.findById(id);
  if (!row) {
    return {
      metadata: null,
      added: [],
      removed: [],
      updated: [],
    };
  }
  const metadata = JSON.parse(row.metadata_json) as ComparisonMetadata;
  const changeRepo = getComparisonChangeRepo(db);
  const added: Array<Record<string, unknown>> = [];
  const removed: Array<Record<string, unknown>> = [];
  const updated: ChangedRecord[] = [];

  const kinds: ComparisonKind[] = filterKind ? [filterKind] : ['added', 'removed', 'updated'];
  for (const kind of kinds) {
    const rows = changeRepo.find({
      where: { comparison_id: id, kind },
      orderBy: 'position',
    });
    for (const r of rows) {
      const data = JSON.parse(r.data_json);
      if (kind === 'added') added.push(data);
      else if (kind === 'removed') removed.push(data);
      else if (kind === 'updated') updated.push(data);
    }
  }

  return { metadata, added, removed, updated };
}
