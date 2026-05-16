import type { DataHubRecordChanges } from '../../../types/datahubSchedule.js';

import { canonicalRecordValue, recordIdentity } from '../comparison/values.js';
export { canonicalRecordValue, recordIdentity, recordValuesEqual } from '../comparison/values.js';

/** Require a usable unique identity instead of silently dropping duplicate or missing-key records. */
function index(
  rows: Array<Record<string, unknown>>,
  keyField: string
): Map<string, Record<string, unknown>> {
  const result = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = recordIdentity(row, keyField);
    if (result.has(key))
      throw new Error(
        `“${keyField}” contains duplicate identities. Choose a unique field before enabling change alerts.`
      );
    result.set(key, row);
  }
  return result;
}
/** Compare snapshots without false positives from row ordering or nested-object property ordering. */
export function compareScheduledRecords(
  before: Array<Record<string, unknown>>,
  after: Array<Record<string, unknown>>,
  keyField: string
): DataHubRecordChanges {
  const a = index(before, keyField);
  const b = index(after, keyField);
  const added: Array<Record<string, unknown>> = [];
  const removed: Array<Record<string, unknown>> = [];
  const updated: DataHubRecordChanges['updated'] = [];
  for (const [key, row] of b) {
    const previous = a.get(key);
    if (!previous) added.push(row);
    else if (canonicalRecordValue(previous) !== canonicalRecordValue(row))
      updated.push({ key: String(row[keyField]), before: previous, after: row });
  }
  for (const [key, row] of a) if (!b.has(key)) removed.push(row);
  return {
    counts: { added: added.length, removed: removed.length, updated: updated.length },
    added,
    removed,
    updated,
  };
}
