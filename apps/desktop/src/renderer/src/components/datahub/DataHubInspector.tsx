import { dataHubApi } from '../../lib/dataHubApi.js';
import { DataHubQualitySettings } from './DataHubQualitySettings.js';
import { DataHubTransformSettings } from './DataHubTransformSettings.js';
import { DataHubQualityReport } from './DataHubQualityReport.js';
import { DataHubRunComparison } from './DataHubRunComparison.js';
import { formatDateTime } from '@flexcrew/core/utils/dateTime.js';
import { DataHubTemplateHistory } from './DataHubTemplateHistory.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { DataHubDatasetView, ExtractionTemplate } from '@flexcrew/core/types/datahub.js';

export type DataHubSelection = { kind: 'dataset' | 'template'; id: string; panel?: 'quality' };
/** Inspect exact template JSON or paginated records/run history while ignoring stale async responses. */
export function DataHubInspector({
  selection,
  sessionName,
  onCatalogChange,
  onClose,
}: {
  selection: DataHubSelection;
  sessionName: string;
  onCatalogChange: () => void;
  onClose: () => void;
}) {
  const [data, setData] = useState<DataHubDatasetView | null>(null);
  const [template, setTemplate] = useState<ExtractionTemplate | null>(null);
  const [runId, setRunId] = useState<string>();
  const [offset, setOffset] = useState(0);
  const [serverSearch, setServerSearch] = useState('');
  const [error, setError] = useState('');
  const [activePanel, setActivePanel] = useState<'history' | 'quality' | 'cleaning'>(
    selection.panel === 'quality' ? 'quality' : 'history'
  );
  const [comparing, setComparing] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const request =
      selection.kind === 'dataset'
        ? dataHubApi.getDataset(selection.id, runId, offset, 100, serverSearch)
        : dataHubApi.getTemplate(selection.id);
    void request
      .then((result) => {
        if (cancelled) return;
        if (!result) throw new Error('Template not found.');
        if (selection.kind === 'dataset') setData(result as DataHubDatasetView);
        else setTemplate(result as ExtractionTemplate);
      })
      .catch((error) => {
        if (!cancelled) setError(String(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selection.id, selection.kind, runId, offset, serverSearch]);
  const selected = data?.runs.find((run) => run.id === data.runId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={selection.kind === 'dataset' ? 'Dataset records' : 'Template JSON'}
      className="absolute inset-0 z-30 flex flex-col bg-surface-sidebar text-white"
    >
      <div className="flex items-center gap-3 p-4 border-b border-white/10 shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold m-0 break-words">
            {data?.dataset.name || template?.name || 'Loading…'}
          </h2>
          <p className="text-xs text-subtle-muted break-all m-0 mt-1">{selection.id}</p>
        </div>
        <button
          type="button"
          title="Close details"
          onClick={onClose}
          className="p-2 bg-transparent border-0 text-white cursor-pointer"
        >
          <X size={18} />
        </button>
      </div>
      {error && (
        <p role="alert" className="p-4 text-sm text-red-300">
          {error}
        </p>
      )}
      {loading && (
        <p role="status" className="px-4 text-xs text-subtle-muted">
          Loading…
        </p>
      )}
      {template && (
        <div className="flex gap-4 px-4 py-2 text-xs border-b border-white/5">
          <button
            aria-pressed={activePanel === 'history'}
            onClick={() => setActivePanel('history')}
            className={activePanel === 'history' ? 'text-blue-300 font-semibold' : 'text-subtle-muted'}
          >
            Template JSON / history
          </button>
          <button
            aria-pressed={activePanel === 'quality'}
            onClick={() => setActivePanel('quality')}
            className={activePanel === 'quality' ? 'text-blue-300 font-semibold' : 'text-subtle-muted'}
          >
            Quality checks
          </button>
          <button
            aria-pressed={activePanel === 'cleaning'}
            onClick={() => setActivePanel('cleaning')}
            className={activePanel === 'cleaning' ? 'text-blue-300 font-semibold' : 'text-subtle-muted'}
          >
            Field cleaning
          </button>
        </div>
      )}
      {template && activePanel === 'quality' && (
        <DataHubQualitySettings
          id={template.id}
          sessionName={sessionName}
          onSaved={(next) => {
            setTemplate(next);
            onCatalogChange();
          }}
        />
      )}
      {template && activePanel === 'cleaning' && (
        <DataHubTransformSettings
          id={template.id}
          sessionName={sessionName}
          onSaved={(next) => {
            setTemplate(next);
            onCatalogChange();
          }}
        />
      )}
      {template && activePanel === 'history' && (
        <DataHubTemplateHistory
          key={template.updatedAt}
          id={selection.id}
          sessionName={sessionName}
          onChange={(next) => {
            setTemplate(next);
            onCatalogChange();
          }}
        />
      )}
      {data && (
        <div className="px-4 py-2 flex gap-4 text-xs">
          <button aria-pressed={!comparing} onClick={() => setComparing(false)}>
            Records
          </button>
          <button aria-pressed={comparing} onClick={() => setComparing(true)}>
            Compare runs
          </button>
        </div>
      )}
      {data && comparing && <DataHubRunComparison data={data} />}
      {data && !comparing && (
        <>
          <div className="px-4 py-3 text-xs shrink-0 flex flex-wrap items-center gap-3">
            <label>
              Run{' '}
              <select
                aria-label="Dataset run"
                value={data.runId || ''}
                onChange={(event) => {
                  setRunId(event.target.value);
                  setOffset(0);
                }}
                className="ml-2 bg-surface-hover text-white border border-white/10 rounded p-1 max-w-[380px]"
              >
                {data.runs.map((run) => (
                  <option key={run.id} value={run.id}>
                    {formatDateTime(run.createdAt, { showTimeZone: true })} · {run.status} ·{' '}
                    {run.rowCount} rows
                  </option>
                ))}
              </select>
            </label>
            <span>
              {selected?.status || 'No runs'}
              {selected?.templateVersion ? ` · template v${selected.templateVersion}` : ''} ·{' '}
              {data.total} rows · {Object.keys(data.dataset.schema).length} fields
            </span>
          </div>
          {selected?.qualityReport && (
            <DataHubQualityReport
              report={selected.qualityReport}
              onShowRow={
                selected.status === 'completed'
                  ? (row) => setOffset(Math.floor((row - 1) / 100) * 100)
                  : undefined
              }
            />
          )}
          {selected?.error && (
            <p role="alert" className="px-4 text-xs text-red-300">
              {selected.error}
            </p>
          )}
          <div className="flex-1 min-h-0 overflow-auto px-4">
            {data.rows.length ? (
              <DataHubRecordsTable
                rows={data.rows}
                totalCount={data.total}
                onServerSearch={(query) => {
                  setServerSearch(query);
                  setOffset(0);
                }}
              />
            ) : (
              <p className="text-sm text-subtle-muted">
                No rows in this run.{' '}
                {selected?.status === 'failed'
                  ? 'See the error above.'
                  : selected?.status === 'running'
                    ? 'Extraction is still running.'
                    : 'Check the page and extraction selectors.'}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 px-4 py-3 text-xs border-t border-white/10 shrink-0">
            <button
              disabled={loading || offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 100))}
              className="bg-white/10 border-0 text-white rounded px-3 py-1 disabled:opacity-30 cursor-pointer"
            >
              Previous
            </button>
            <span>
              {data.total ? offset + 1 : 0}–{offset + data.rows.length} of {data.total}
            </span>
            <button
              disabled={loading || offset + 100 >= data.total}
              onClick={() => setOffset(offset + 100)}
              className="bg-white/10 border-0 text-white rounded px-3 py-1 disabled:opacity-30 cursor-pointer"
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}
