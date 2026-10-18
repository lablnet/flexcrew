import { dataHubApi } from '../../lib/dataHubApi.js';
import { useState } from 'react';
import { formatDateTime } from '@flexcrew/core/utils/dateTime.js';
import type { DataHubDatasetView } from '@flexcrew/core/types/datahub.js';
import { useRunComparison } from '../../hooks/useRunComparison.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';

/** Select any two completed snapshots; page server-computed changes without comparing truncated UI records. */
export function DataHubRunComparison({ data }: { data: DataHubDatasetView }) {
  const runs = data.runs.filter((run) => run.status === 'completed');
  const [before, setBefore] = useState(runs[1]?.id ?? '');
  const [after, setAfter] = useState(runs[0]?.id ?? '');
  const [key, setKey] = useState('');
  const [kind, setKind] = useState<'added' | 'removed' | 'updated'>('updated');
  const [offset, setOffset] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const { result, error, loading, progress, cancel, retry } = useRunComparison({
    datasetId: data.dataset.id,
    beforeRunId: before,
    afterRunId: after,
    keyField: key,
    kind,
    offset,
  });
  const fields = [
    ...new Set([
      ...Object.keys(data.dataset.schema),
      ...data.rows.flatMap((row) => Object.keys(row)),
    ]),
  ];
  /** Reset paging whenever comparison direction, identity, or change category changes. */
  const change = (set: (value: string) => void, value: string) => {
    set(value);
    setOffset(0);
  };
  const selectClass = 'block mt-1 bg-surface-hover border border-white/10 rounded p-2 max-w-full';
  const runOptions = runs.map((run) => (
    <option key={run.id} value={run.id}>
      {formatDateTime(run.createdAt, { showTimeZone: true })} · {run.rowCount} rows ·{' '}
      {run.id.slice(-8)}
      {run.templateVersion ? ` · v${run.templateVersion}` : ''}
    </option>
  ));
  const handleExport = async (
    format: 'xlsx' | 'csv' | 'json',
    exportKind: 'all' | 'added' | 'removed' | 'updated'
  ) => {
    if (!dataHubApi.canExportComparison() || exporting) return;
    setExporting(true);
    setExportStatus(null);
    setExportError(null);
    try {
      const filePath = await dataHubApi.exportComparison({
        datasetId: data.dataset.id,
        beforeRunId: before,
        afterRunId: after,
        keyField: key,
        format,
        kind: exportKind,
      });
      setExportStatus(`Exported changes to ${filePath}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-label="Run comparison" className="flex-1 min-h-0 flex flex-col px-4 pb-4 text-xs">
      <div className="flex flex-wrap gap-4 py-3">
        <label>
          Before
          <select
            aria-label="Compare before run"
            className={selectClass}
            value={before}
            onChange={(e) => change(setBefore, e.target.value)}
          >
            {runOptions}
          </select>
        </label>
        <label>
          After
          <select
            aria-label="Compare after run"
            className={selectClass}
            value={after}
            onChange={(e) => change(setAfter, e.target.value)}
          >
            {runOptions}
          </select>
        </label>
        <label>
          Unique record identity
          <select
            aria-label="Compare identity field"
            className={selectClass}
            value={key}
            onChange={(e) => change(setKey, e.target.value)}
          >
            <option value="">Choose a field…</option>
            {fields.map((field) => (
              <option key={field}>{field}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-subtle-muted mb-3">
        Choose a stable, unique ID or URL. Row ordering is ignored. Changing the identity value
        counts as a removal and an addition. Only completed runs can be compared.
      </p>
      {runs.length < 2 && <p role="status">Two completed runs are needed to compare records.</p>}
      {error && (
        <p role="alert" className="text-red-300 py-3">
          {error} <button onClick={retry}>Retry comparison</button>
        </p>
      )}
      {loading && (
        <div role="status" className="flex gap-3 py-2">
          <span>
            {progress
              ? `${progress.phase}: ${progress.processed} / ${progress.total} records`
              : 'Preparing comparison…'}
          </span>
          <button onClick={cancel}>Cancel comparison</button>
        </div>
      )}
      {result && (
        <>
          <p className="mb-3">
            {result.beforeCount} records before → {result.afterCount} records after
          </p>
          <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
            <div className="flex gap-2" role="group" aria-label="Change categories">
              {(['added', 'removed', 'updated'] as const).map((category) => (
                <button
                  type="button"
                  key={category}
                  aria-pressed={category === kind}
                  onClick={() => {
                    setKind(category);
                    setOffset(0);
                  }}
                  className={`rounded px-3 py-2 ${category === kind ? 'bg-indigo-500/30 text-indigo-200' : 'bg-white/10'}`}
                >
                  {category === 'updated' ? 'Changed' : category === 'added' ? 'Added' : 'Removed'} (
                  {result.counts[category]})
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExport('xlsx', 'all')}
                title="Export all changes (Summary, Added, Removed, Changed) to Excel"
                className="rounded px-3 py-1.5 bg-blue-600/30 text-blue-200 hover:bg-blue-600/40 border border-blue-500/30 disabled:opacity-50 transition"
              >
                {exporting ? 'Exporting…' : 'Export Excel (.xlsx)'}
              </button>
              <button
                type="button"
                disabled={exporting || result.counts[kind] === 0}
                onClick={() => handleExport('csv', kind)}
                title={`Export current ${kind === 'updated' ? 'changed' : kind} records to CSV`}
                className="rounded px-3 py-1.5 bg-white/10 hover:bg-white/20 border border-white/10 text-subtle-light disabled:opacity-30 transition"
              >
                Export {kind === 'updated' ? 'Changed' : kind === 'added' ? 'Added' : 'Removed'} (.csv)
              </button>
            </div>
          </div>
          {exportStatus && (
            <p role="status" className="text-emerald-300 py-1 mb-2">
              {exportStatus}
            </p>
          )}
          {exportError && (
            <p role="alert" className="text-red-300 py-1 mb-2">
              {exportError}
            </p>
          )}
          <div className="flex-1 min-h-0 overflow-auto">
            {!result.counts[kind] ? (
              <p>No {kind === 'updated' ? 'changed' : kind} records.</p>
            ) : kind === 'updated' ? (
              result.updated.map((item, index) => (
                <article key={offset + index} className="mb-4 border border-white/10 rounded p-3">
                  <h3 className="font-semibold mb-2">
                    {key}: {item.key}
                  </h3>
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr>
                        <th className="p-2">Field</th>
                        <th className="p-2">Before</th>
                        <th className="p-2">After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...new Set([...Object.keys(item.before), ...Object.keys(item.after)])].map(
                        (field) => (
                          <tr
                            key={field}
                            data-field-changed={item.changedFields.includes(field)}
                            className={
                              item.changedFields.includes(field)
                                ? 'bg-amber-500/10'
                                : 'text-subtle-muted'
                            }
                          >
                            <th className="p-2 align-top">
                              {field}
                              {item.changedFields.includes(field) ? ' · changed' : ''}
                            </th>
                            <td className="p-2 align-top whitespace-pre-wrap break-all">
                              {display(item.before, field)}
                            </td>
                            <td className="p-2 align-top whitespace-pre-wrap break-all">
                              {display(item.after, field)}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </article>
              ))
            ) : (
              <DataHubRecordsTable rows={kind === 'added' ? result.added : result.removed} />
            )}
          </div>
          <div className="flex items-center gap-3 mt-3">
            <button
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - result.limit))}
              className="disabled:opacity-30"
            >
              Previous changes
            </button>
            <span>
              {result.counts[kind] ? offset + 1 : 0}–
              {Math.min(offset + result.limit, result.counts[kind])} of {result.counts[kind]}
            </span>
            <button
              disabled={offset + result.limit >= result.counts[kind]}
              onClick={() => setOffset(offset + result.limit)}
              className="disabled:opacity-30"
            >
              Next changes
            </button>
          </div>
        </>
      )}
    </section>
  );
}
/** Distinguish removed fields, nulls, and empty strings in the before/after view. */
function display(row: Record<string, unknown>, field: string): string {
  if (!Object.hasOwn(row, field)) return '(missing)';
  const value = row[field];
  return typeof value === 'string'
    ? value || '(empty string)'
    : (JSON.stringify(value) ?? String(value));
}
