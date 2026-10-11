import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { problemRows, problemSummary } from '../../../lib/codeIndexView.js';

/** The files the index could not use and why. Ordinary search still covers them. */
export function IndexProblems({ status }: { status: CodeIndexStatus }) {
  const summary = problemSummary(status);
  if (!summary) return null;
  const rows = problemRows(status.problems);
  const hidden = status.skipped + status.failed - rows.length;
  return (
    <details className="group text-xs">
      <summary className="cursor-pointer text-subtle hover:text-white">{summary}</summary>
      <ul className="m-0 mt-2 flex max-h-56 list-none flex-col gap-1.5 overflow-y-auto p-0">
        {rows.map(row => (
          <li key={row.path} className="min-w-0">
            <div className="truncate font-mono" title={row.path}>{row.path}</div>
            <div className={row.kind === 'failed' ? 'text-amber-300' : 'text-subtle'}>{row.reason}{row.detail ? `: ${row.detail}` : ''}</div>
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="m-0 mt-1.5 text-subtle">and {hidden.toLocaleString()} more. Ordinary search still finds these files.</p>}
      {hidden <= 0 && <p className="m-0 mt-1.5 text-subtle">Ordinary search still finds these files.</p>}
    </details>
  );
}
