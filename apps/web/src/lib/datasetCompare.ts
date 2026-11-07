type Row = Record<string, string>;

export interface RowChange { key: string; fields: Array<{ column: string; before: string; after: string }> }
export interface DatasetDiff {
  added: Row[];
  removed: Row[];
  changed: RowChange[];
  unchanged: number;
  /** Rows whose key was empty or repeated: they cannot be matched, so they are left out of the comparison. */
  skipped: number;
}

/** Indexes rows by key; rows with an empty or already seen key are counted as skipped. */
function byKey(rows: readonly Row[], key: string): { map: Map<string, Row>; skipped: number } {
  const map = new Map<string, Row>();
  let skipped = 0;
  for (const row of rows) {
    const k = (row[key] ?? '').trim();
    if (!k || map.has(k)) { skipped += 1; continue; }
    map.set(k, row);
  }
  return { map, skipped };
}

/** Compares two versions of the same table by a key column: what was added, removed, or changed in the shared columns. */
export function compareDatasets(before: { columns: readonly string[]; rows: readonly Row[] }, after: { columns: readonly string[]; rows: readonly Row[] }, key: string): DatasetDiff {
  const left = byKey(before.rows, key);
  const right = byKey(after.rows, key);
  const shared = before.columns.filter((c) => c !== key && after.columns.includes(c));
  const diff: DatasetDiff = { added: [], removed: [], changed: [], unchanged: 0, skipped: left.skipped + right.skipped };
  for (const [k, row] of right.map) {
    const old = left.map.get(k);
    if (!old) { diff.added.push(row); continue; }
    const fields = shared.filter((c) => (old[c] ?? '') !== (row[c] ?? '')).map((column) => ({ column, before: old[column] ?? '', after: row[column] ?? '' }));
    if (fields.length) diff.changed.push({ key: k, fields }); else diff.unchanged += 1;
  }
  for (const [k, row] of left.map) if (!right.map.has(k)) diff.removed.push(row);
  return diff;
}

/** Columns both tables have, which can serve as the key. */
export const sharedColumns = (a: readonly string[], b: readonly string[]): string[] => a.filter((c) => b.includes(c));
