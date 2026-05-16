import type { QualityReport } from '@flexcrew/core/types/datahubQuality.js';

/** Show bounded issue examples with full counts and original one-based extraction row numbers. */
export function DataHubQualityReport({
  report,
  onShowRow,
}: {
  report: QualityReport;
  onShowRow?: (row: number) => void;
}) {
  const color =
    report.status === 'passed'
      ? 'text-emerald-300'
      : report.status === 'warning'
        ? 'text-amber-300'
        : 'text-red-300';
  return (
    <details
      className="mx-4 my-2 rounded border border-white/10 p-3 text-xs shrink-0 max-h-64 overflow-auto"
      open={report.status !== 'passed'}
    >
      <summary className={`cursor-pointer ${color}`}>
        Quality {report.status} · {report.rowCount} rows checked · {report.totalIssues} issues
      </summary>
      <p className="my-2 text-subtle-muted">
        {report.rules.onFailure === 'block' ? 'Blocking policy' : 'Warning policy'} ·{' '}
        {report.counts.missing_required} missing required · {report.counts.duplicate_row} duplicate
        rows · {report.counts.invalid_url} invalid URLs · {report.counts.row_count} row-count
        violations
      </p>
      {report.status === 'failed' && (
        <p className="mb-2 text-red-300">
          This run did not save records. Previous successful records are preserved.
        </p>
      )}
      {report.truncated && (
        <p className="mb-2 text-subtle-muted">
          Showing the first {report.issues.length} issues. Counts include all records.
        </p>
      )}
      {report.issues.length > 0 && (
        <table className="w-full text-left">
          <thead>
            <tr>
              <th className="p-1">Row</th>
              <th className="p-1">Field</th>
              <th className="p-1">Issue</th>
            </tr>
          </thead>
          <tbody>
            {report.issues.map((issue, index) => (
              <tr key={index} className="border-t border-white/10">
                <td className="p-1 align-top">
                  {issue.row && onShowRow ? (
                    <button
                      className="text-indigo-300 underline"
                      onClick={() => onShowRow(issue.row!)}
                    >
                      {issue.row}
                    </button>
                  ) : (
                    (issue.row ?? 'All')
                  )}
                </td>
                <td className="p-1 align-top break-all">{issue.field ?? '—'}</td>
                <td className="p-1 align-top">{issue.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
