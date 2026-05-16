import type { DataHubRecordChanges } from '../../../types/datahubSchedule.js';

/** Canonicalize nested JSON object keys while retaining meaningful array ordering and primitive types. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map(
          (key) => JSON.stringify(key) + ':' + canonical((value as Record<string, unknown>)[key])
        )
        .join(',') +
      '}'
    );
  return JSON.stringify(value) ?? 'null';
}
/** Require a usable unique identity instead of silently dropping duplicate or missing-key records. */
function index(
  rows: Array<Record<string, unknown>>,
  keyField: string
): Map<string, Record<string, unknown>> {
  const result = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const value = row[keyField];
    if (
      value === null ||
      value === undefined ||
      (typeof value === 'string' && !value.trim()) ||
      !['string', 'number', 'boolean'].includes(typeof value)
    )
      throw new Error(
        `“${keyField}” must have a non-empty unique value on every record. Choose another identity field.`
      );
    const key = canonical(value);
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
    else if (canonical(previous) !== canonical(row))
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
