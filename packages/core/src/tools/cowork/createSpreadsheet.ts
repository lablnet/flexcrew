/**
 * Cowork tool: create CSV or XLSX spreadsheets in outputs/.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { CREATE_SPREADSHEET_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/createSpreadsheet.js';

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
    const ws = this.workspace;
    const outputsDir = path.join(ws.root, 'outputs');
    if (!fs.existsSync(outputsDir)) fs.mkdirSync(outputsDir, { recursive: true });
    const outPath = path.join(outputsDir, filename);

    if (filename.endsWith('.csv')) {
      const lines = [
        headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
        ...rows.map((r) =>
          r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')
        ),
      ];
      fs.writeFileSync(outPath, lines.join('\n'), 'utf-8');
      return `[OK] Created outputs/${filename} (${rows.length} rows)`;
    }

    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(sheet_name);
      sheet.addRow(headers);
      for (const row of rows) sheet.addRow(row);
      await workbook.xlsx.writeFile(outPath);
      return `[OK] Created outputs/${filename} (${rows.length} rows, xlsx)`;
    } catch {
      const csvPath = outPath.replace(/\.xlsx?$/i, '.csv');
      const lines = [
        headers.join(','),
        ...rows.map((r) => r.map(String).join(',')),
      ];
      fs.writeFileSync(csvPath, lines.join('\n'), 'utf-8');
      return `[OK] exceljs unavailable — created ${path.basename(csvPath)} instead`;
    }
  }
}