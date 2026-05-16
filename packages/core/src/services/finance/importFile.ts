import { parseTabularFile } from '../../utils/tabular.js';
import type { FinanceImportPreview } from '../../types/finance.js';

/** Parse spreadsheet files only in the trusted host; formulas are never executed. */
export async function parseFinanceFile(source: string, bytes: Uint8Array): Promise<FinanceImportPreview> {
  return parseTabularFile(source, bytes, {
    maxBytes: 5_000_000,
    maxSheets: 20,
    maxRowsPerSheet: 20_000,
    maxColumnsPerSheet: 100,
  });
}
