/** Return a stable union of keys so sparse rows retain all columns in any export. */
export function getRecordColumns(rows: Array<Record<string, unknown>>): string[] {
  return [...new Set(rows.flatMap((row) => Object.keys(row)))];
}
