import { getRecordColumns } from '@flexcrew/core/services/datahub/recordColumns.js';
interface RecordsTableProps {
  rows: Array<Record<string, unknown>>;
  compact?: boolean;
}
/** Format values consistently in both the live preview and persisted dataset views. */
export function formatDataHubValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Display every observed column, including fields absent from the first record. */
export function DataHubRecordsTable({ rows, compact = false }: RecordsTableProps) {
  const columns = getRecordColumns(rows);
  const cellClass = compact
    ? 'p-2 border-b border-white/5 max-w-48 truncate'
    : 'p-2 border border-white/10 align-top min-w-[140px] max-w-[500px] break-words';
  return (
    <table className="border-collapse text-xs w-full">
      <thead className="sticky top-0 bg-[#202029]">
        <tr>
          {columns.map((column) => (
            <th key={column} className="text-left p-2 border-b border-white/10">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {columns.map((column) => (
              <td key={column} className={cellClass}>
                {formatDataHubValue(row[column])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
