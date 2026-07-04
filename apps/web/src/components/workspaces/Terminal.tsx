import { Terminal as TerminalIcon } from 'lucide-react';
import type { WorkspaceFilesApi } from '../../hooks/useWorkspaceFiles.js';
import { useTerminal } from '../../hooks/useTerminal.js';

/** Runs commands in the isolated sandbox (no network) against the workspace's files. */
export function Terminal({ files }: { files: WorkspaceFilesApi }) {
  const terminal = useTerminal(files.run);
  return (
    <section aria-label="Terminal" className="flex h-56 shrink-0 flex-col border-t border-white/[0.06] bg-surface-code">
      <div className="flex items-center justify-between px-3 py-1.5 text-2xs text-subtle">
        <span className="inline-flex items-center gap-1.5"><TerminalIcon className="h-3 w-3" /> Sandbox terminal — offline, resets each command</span>
        {terminal.entries.length > 0 && <button type="button" onClick={terminal.clear} className="cursor-pointer border-0 bg-transparent text-2xs text-subtle hover:text-white">Clear</button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 font-mono text-xs text-white/85">
        {terminal.entries.map((entry) => (
          <div key={entry.id} className="mb-2">
            <div className="text-brand-lighter">$ {entry.command}</div>
            {entry.result?.stdout && <pre className="m-0 whitespace-pre-wrap">{entry.result.stdout}</pre>}
            {entry.result?.stderr && <pre className="m-0 whitespace-pre-wrap text-amber-300/90">{entry.result.stderr}</pre>}
            {entry.result && <div className="text-2xs text-subtle">{entry.result.timedOut ? 'timed out' : `exit ${entry.result.exitCode}`}{entry.result.changed.length ? ` · changed: ${entry.result.changed.join(', ')}` : ''}</div>}
          </div>
        ))}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void terminal.submit(); }} className="flex items-center gap-2 border-t border-white/[0.06] px-3 py-1.5">
        <span className="font-mono text-xs text-brand-lighter">$</span>
        <input aria-label="Command" value={terminal.command} onChange={(event) => terminal.setCommand(event.target.value)} disabled={files.running}
          placeholder={files.running ? 'Running…' : 'ls -la'} className="min-w-0 flex-1 border-0 bg-transparent font-mono text-xs text-white outline-none placeholder:text-subtle-dim" />
      </form>
    </section>
  );
}
