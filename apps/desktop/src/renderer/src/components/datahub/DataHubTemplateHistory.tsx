import { dataHubApi } from '../../lib/dataHubApi.js';
import { formatDateTime } from '@flexcrew/core/utils/dateTime.js';
import { useEffect, useState } from 'react';
import type { ExtractionTemplate, TemplateHistory } from '@flexcrew/core/types/datahub.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';

/** Inspect immutable versions and explicitly approve/reject a verified repair before replacement. */
export function DataHubTemplateHistory({
  id,
  sessionName,
  onChange,
}: {
  id: string;
  sessionName: string;
  onChange(template: ExtractionTemplate): void;
}) {
  const [history, setHistory] = useState<TemplateHistory | null>(null);
  const [version, setVersion] = useState('current');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void dataHubApi
      .getTemplateHistory(id)
      .then((result) => {
        if (!cancelled) {
          setHistory(result);
          setError('');
        }
      })
      .catch((cause) => {
        if (!cancelled) setError(String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [id, refresh]);
  /** Resolve the exact displayed proposal; stale approvals are rejected by the repository transaction. */
  const decide = async (reviewId: string, decision: 'approve' | 'reject') => {
    setBusy(true);
    setError('');
    try {
      const template = await dataHubApi.reviewTemplate(sessionName, reviewId, decision);
      setRefresh((value) => value + 1);
      setVersion('current');
      onChange(template);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  const selected =
    version === 'current'
      ? history?.current
      : history?.versions.find((item) => item.id === version)?.template;
  const pending = history?.reviews.filter((review) => review.status === 'pending') ?? [];
  return (
    <div className="flex-1 min-h-0 overflow-auto p-4 space-y-4">
      {error && (
        <p role="alert" className="text-xs text-red-300">
          {error}
        </p>
      )}
      {!history && !error && <p role="status">Loading template history…</p>}
      {history && (
        <>
          <label className="text-xs">
            Template version{' '}
            <select
              aria-label="Template version"
              value={version}
              onChange={(event) => setVersion(event.target.value)}
              className="rounded bg-surface-hover text-white p-1 border border-white/10"
            >
              <option value="current">Current · v{history.versions[0]?.version ?? 1}</option>
              {history.versions.map((item) => (
                <option key={item.id} value={item.id}>
                  v{item.version} · {formatDateTime(item.createdAt, { showTimeZone: true })} ·{' '}
                  {item.reason}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs break-all">{selected?.sourceUrl}</p>
          <pre className="overflow-auto p-3 text-xs bg-surface-card max-h-80">
            {JSON.stringify(selected?.templates, null, 2)}
          </pre>
          <h3 className="text-sm">Repair review ({pending.length})</h3>
          {!pending.length && (
            <p className="text-xs text-subtle-muted">
              No pending repairs. Saved versions remain available above.
            </p>
          )}
          {pending.map((review) => (
            <section
              key={review.id}
              className="rounded border border-amber-400/30 p-3 space-y-3"
              aria-label="Pending template repair"
            >
              <p className="text-xs text-amber-300">
                Verified proposal · {review.rowCount} rows ·{' '}
                {formatDateTime(review.createdAt, { showTimeZone: true })}. The active template is
                unchanged.
              </p>
              <p className="text-xs break-all">
                Proposed name: {review.candidate.name} · Source: {review.candidate.sourceUrl}
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <strong>Current definition</strong>
                  <pre className="overflow-auto max-h-72 bg-surface-card p-2">
                    {JSON.stringify(
                      { templates: history.current.templates, schema: history.current.schema },
                      null,
                      2
                    )}
                  </pre>
                </div>
                <div>
                  <strong>Proposed definition</strong>
                  <pre className="overflow-auto max-h-72 bg-surface-card p-2">
                    {JSON.stringify(
                      { templates: review.candidate.templates, schema: review.candidate.schema },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
              <p className="text-xs">Verified record preview ({review.records.length} shown)</p>
              <div className="overflow-auto max-h-52">
                <DataHubRecordsTable rows={review.records} compact />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void decide(review.id, 'approve')}
                  className="rounded bg-indigo-500/20 text-indigo-200 border-0 px-3 py-2 text-xs cursor-pointer disabled:opacity-40"
                >
                  Approve replacement
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void decide(review.id, 'reject')}
                  className="rounded bg-white/10 text-white border-0 px-3 py-2 text-xs cursor-pointer disabled:opacity-40"
                >
                  Reject repair
                </button>
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
