import { useEffect, useState } from 'react';
import type { BrowserControl, DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';

/** Present live run timing and a human handoff without exposing any credential inputs to chat. */
export function DataHubRunStatus({
  state,
  busy,
  control,
}: {
  state: DataHubBrowserState | null;
  busy: boolean;
  control(action: BrowserControl): void;
}) {
  const [now, setNow] = useState(Date.now());
  const execution = state?.execution;
  const active = execution?.status === 'running' || execution?.status === 'waiting';
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active]);
  if (!execution && !state?.handoff) return null;
  return (
    <div className="px-3 pb-2 text-xs shrink-0 space-y-2" aria-live="polite">
      {state?.handoff && (
        <div
          role="status"
          className="rounded border border-amber-400/30 bg-amber-400/10 p-3 text-amber-100"
        >
          <strong>
            {state.handoff.kind === 'login' ? 'Sign-in needed' : 'Human verification needed'}
          </strong>
          <p className="my-2">{state.handoff.message}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => control('resume')}
            className="rounded bg-emerald-500/30 px-3 py-1.5 text-emerald-100 border-0 cursor-pointer disabled:opacity-40"
          >
            {state.handoff.kind === 'login'
              ? 'I’m signed in — Continue'
              : 'Verification completed — Continue'}
          </button>
        </div>
      )}
      {execution && (
        <div
          role="status"
          className={
            execution.status === 'failed' || execution.status === 'timed_out'
              ? 'text-red-300'
              : 'text-emerald-300'
          }
        >
          <span className="capitalize">{execution.status.replace('_', ' ')} · </span>
          {state?.handoff ? 'Waiting for your continuation.' : execution.message}
          <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-[#b0b0c0]">
            {execution.step !== undefined && <span>Step {execution.step}</span>}
            {execution.page !== undefined && <span>Page {execution.page}</span>}
            {execution.rowCount !== undefined && <span>{execution.rowCount} rows</span>}
            {active && execution.startedAt && (
              <span>{Math.max(0, Math.floor((now - execution.startedAt) / 1000))}s elapsed</span>
            )}
            {active && execution.deadlineAt && (
              <span>
                {Math.max(0, Math.ceil((execution.deadlineAt - now) / 1000))}s budget remaining
              </span>
            )}
          </div>
        </div>
      )}
      {active && (
        <button
          type="button"
          onClick={() => control('cancel-run')}
          className="rounded border border-red-400/40 bg-red-500/10 px-3 py-1 text-red-200 cursor-pointer"
        >
          Cancel run
        </button>
      )}
    </div>
  );
}
