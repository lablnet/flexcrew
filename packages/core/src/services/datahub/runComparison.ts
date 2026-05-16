import type { DatasetStore } from './datasetStore.js';
import { openDataHubDatabase } from './database.js';
import { RunComparisonSchema, sourceRevisions, readComparisonPage } from './comparison/cache.js';
import { computeComparison } from './comparison/compute.js';
export { RunComparisonSchema } from './comparison/cache.js';
export type { RunComparisonInput, RunComparisonResult } from '../../types/datahubComparison.js';
/** Synchronous service for core callers/tests; desktop dispatches this work to its dedicated worker. */
export function compareDatasetRuns(store: DatasetStore, input: unknown) {
  const db = openDataHubDatabase(store.databasePath);
  try {
    const settings = RunComparisonSchema.parse(input);
    return (
      db.transaction(() => {
        sourceRevisions(db, settings);
        return readComparisonPage(db, settings, true);
      })() ??
      computeComparison(
        db,
        settings,
        () => {},
        () => {}
      )
    );
  } finally {
    db.close();
  }
}
