/** Empty or blank records must never be presented as successful extraction. */
export function assertExtractionRows(rows: Array<Record<string, unknown>>): void {
  if (
    !rows.length ||
    !rows.some((row) =>
      Object.values(row).some(
        (value) => value !== null && value !== undefined && String(value).trim() !== ''
      )
    )
  ) {
    throw new Error(
      'Validation failed: template returned no usable records. Nothing was saved. Navigate to the source URL, take a fresh DOM snapshot, fix the selectors, and validate again. Do not substitute rows from chat or read_url.'
    );
  }
}
