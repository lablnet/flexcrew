import { Loader2, Play } from 'lucide-react';
import { EmptyState, InlineError } from '@flexcrew/ui';
import type { useTestRuns } from '../../hooks/useTestRuns.js';

/** Runs a test command in the sandbox and lists the last runs with their results. */
export function TestsTab({ tests }: { tests: ReturnType<typeof useTestRuns> }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto p-3">
      <form onSubmit={(e) => { e.preventDefault(); void tests.run(); }} className="flex gap-1.5">
        <input aria-label="Test command" value={tests.command} onChange={(e) => tests.setCommand(e.target.value)} disabled={tests.running}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-brand" />
        <button type="submit" disabled={tests.running || !tests.command.trim()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-brand px-2.5 py-1.5 text-xs font-medium text-brand-on disabled:opacity-40">
          {tests.running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Run
        </button>
      </form>
      {tests.error && <InlineError message={tests.error} />}
      {tests.runs.length === 0 && <EmptyState compact title="No runs yet" hint="Run your project's tests in the sandbox." />}
      {tests.runs.map((run, index) => (
        <details key={run.id} open={index === 0} className="rounded-xl border border-white/10 bg-white/[0.02]">
          <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs">
            <span className={`rounded-full px-2 py-0.5 text-2xs font-medium ${run.ok ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
              {run.timedOut ? 'Timed out' : run.ok ? 'Passed' : 'Failed'}
            </span>
            <span className="min-w-0 truncate font-mono text-white" title={run.command}>{run.command}</span>
            <span className="ml-auto shrink-0 text-2xs text-subtle">{new Date(run.at).toLocaleTimeString()}</span>
          </summary>
          {run.summary && <p className="m-0 px-3 pb-1 text-xs text-subtle-light">{run.summary}</p>}
          <pre className="m-0 max-h-72 overflow-auto whitespace-pre-wrap border-t border-white/[0.06] p-3 font-mono text-2xs text-subtle-light">{run.output || '(no output)'}</pre>
        </details>
      ))}
    </div>
  );
}
