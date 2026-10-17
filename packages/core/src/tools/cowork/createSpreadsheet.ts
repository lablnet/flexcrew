/**
 * Cowork tool: create CSV or XLSX spreadsheets in outputs/.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { writeSpreadsheetFile } from '../../utils/spreadsheet.js';
import { CREATE_SPREADSHEET_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/createSpreadsheet.js';
import { resolveCoworkOutputPath } from './coworkPaths.js';
import { requestApproval } from '../../services/agent/approval.js';

const schema = z.object({
  filename: z.string().describe('Output filename under outputs/ (e.g. report.xlsx or report.csv)'),
  sheet_name: z.string().optional().describe('Sheet name for xlsx'),
  headers: z.array(z.string()).describe('Column headers'),
  rows: z.array(z.array(z.union([z.string(), z.number()]))).describe('Data rows'),
});

/**
 * Writes tabular data as CSV or XLSX (falls back to CSV if exceljs is unavailable).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CreateSpreadsheetTool extends CoreTool<typeof schema> {
  name = 'create_spreadsheet';
  description = CREATE_SPREADSHEET_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ filename, sheet_name = 'Sheet1', headers, rows }: z.infer<typeof schema>): Promise<string> {
    const resolved = resolveCoworkOutputPath(this.workspace, filename);
    if (!resolved.ok) return resolved.error;
    const { outPath } = resolved;
    const [approved, reason] = await requestApproval('file_write', `Create spreadsheet outputs/${filename}`, [outPath]);
    if (!approved) return `[DENIED] ${reason}`;

    const result = await writeSpreadsheetFile(outPath, { sheetName: sheet_name, headers, rows });
    if (result.fallbackToCsv) {
      return `[OK] exceljs unavailable — created ${path.basename(result.path)} instead`;
    }
    return `[OK] Created outputs/${path.basename(result.path)} (${result.rowCount} rows${result.format === 'xlsx' ? ', xlsx' : ''})`;
  }
}