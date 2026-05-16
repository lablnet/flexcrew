/** Canonicalize nested JSON object keys while retaining meaningful array ordering and primitive types. */
export function canonicalRecordValue(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalRecordValue).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map(
          (key) =>
            JSON.stringify(key) +
            ':' +
            canonicalRecordValue((value as Record<string, unknown>)[key])
        )
        .join(',') +
      '}'
    );
  return JSON.stringify(value) ?? 'null';
}

/** Compare JSON field values with the same ordering rules used for whole records. */
export function recordValuesEqual(before: unknown, after: unknown): boolean {
  return canonicalRecordValue(before) === canonicalRecordValue(after);
}

/** Validate an identity once for both scheduled in-memory comparisons and disk-backed worker comparisons. */
export function recordIdentity(row: Record<string, unknown>, keyField: string): string {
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
  return canonicalRecordValue(value);
}
