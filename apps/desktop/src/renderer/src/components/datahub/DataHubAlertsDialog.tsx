import { dataHubApi } from '../../lib/dataHubApi.js';
import { formatDateTime } from '@flexcrew/core/utils/dateTime.js';
import { useState } from 'react';
import type {
  DataHubScheduleAlert,
  DataHubRecordChanges,
} from '@flexcrew/core/types/datahubSchedule.js';

interface Props {
  alerts: DataHubScheduleAlert[];
  sessionName: string;
  error: string;
  onClose(): void;
}
/** Present durable actionable events and their retained before/after records, including alerts missed by the OS. */
export function DataHubAlertsDialog({ alerts, sessionName, error: loadError, onClose }: Props) {
  const [details, setDetails] = useState<{ id: string; changes: DataHubRecordChanges } | null>(
    null
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Acknowledge an alert only after its requested details have been retrieved successfully. */
  const act = async (
    alert: DataHubScheduleAlert | undefined,
    operation: () => Promise<unknown>
  ) => {
    setBusy(true);
    setError('');
    try {
      await operation();
      await dataHubApi.readAlert(alert?.id);
    } catch (error) {
      setError(String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="absolute inset-0 z-50 bg-scrim flex items-center justify-center p-5">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="alerts-title"
        className="w-full max-w-3xl max-h-full overflow-y-auto rounded-xl border border-white/10 bg-surface-panel p-5 text-sm text-white"
      >
        <div className="flex justify-between">
          <h2 id="alerts-title" className="text-lg font-semibold">
            DataHub alerts
          </h2>
          <div className="flex gap-4">
            <button disabled={busy} onClick={() => void act(undefined, async () => {})}>
              Mark all read
            </button>
            <button onClick={onClose}>Close</button>
          </div>
        </div>
        <p className="my-3 text-xs text-gray-400">
          Latest 100 alerts. Unchanged runs remain quiet. Comparison previews show up to 100 records
          per change type.
        </p>
        {(error || loadError) && (
          <p role="alert" className="text-red-300 break-words">
            {error || loadError}
          </p>
        )}
        {!alerts.length && <p className="py-8 text-gray-400">No alerts yet.</p>}
        {alerts.map((alert) => (
          <article key={alert.id} className="my-3 rounded border border-white/10 p-3">
            <h3 className="font-semibold">
              {!alert.readAt ? '● ' : ''}
              {alert.name} · {alert.kind}
            </h3>
            <p className="my-1 text-xs text-gray-400">
              {formatDateTime(alert.createdAt, { showTimeZone: true })}
            </p>
            <p className="break-words">{alert.message}</p>
            <div className="mt-3 flex gap-4 text-indigo-300">
              {!alert.readAt && (
                <button disabled={busy} onClick={() => void act(alert, async () => {})}>
                  Mark read
                </button>
              )}
              {alert.kind === 'changes' && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void act(alert, async () =>
                      setDetails({
                        id: alert.id,
                        changes: await dataHubApi.alertChanges(alert.id),
                      })
                    )
                  }
                >
                  View changes
                </button>
              )}
              {alert.kind === 'attention' && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void act(alert, () =>
                      dataHubApi.openScheduleBrowser(sessionName, alert.scheduleId)
                    )
                  }
                >
                  Open sign-in browser
                </button>
              )}
            </div>
            {details?.id === alert.id && (
              <div className="mt-3 space-y-3">
                {(['added', 'removed', 'updated'] as const).map((kind) => (
                  <div key={kind}>
                    <h4>
                      {kind} ({details.changes.counts[kind]})
                    </h4>
                    <pre className="text-xs whitespace-pre-wrap break-all bg-surface-code rounded p-2 max-h-64 overflow-auto">
                      {JSON.stringify(details.changes[kind], null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
