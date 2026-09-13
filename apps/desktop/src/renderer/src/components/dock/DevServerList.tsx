import { useState } from 'react';
import { Server } from 'lucide-react';
import { useDevServerLogs } from '../../hooks/useDevServerLogs.js';
import type { PreviewInfo } from '@flexcrew/core/services/preview/DevServerManager.js';

function ServerRow({ server, stopping, stop }: { server: PreviewInfo; stopping: boolean; stop: (name: string) => void }) {
  const [showLogs, setShowLogs] = useState(false);
  const output = useDevServerLogs(server.name, showLogs);
  const button = 'cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-2xs text-white transition hover:bg-white/[0.1] disabled:cursor-default disabled:opacity-40';
  return (
    <li className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
      <div className="flex items-center gap-2.5">
        <Server size={14} className={server.running ? 'shrink-0 text-emerald-400' : 'shrink-0 text-subtle'} />
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-xs font-medium text-white">{server.name}</p>
          <p className="m-0 truncate font-mono text-2xs text-subtle" title={server.url}>{server.url}{server.running ? '' : ' (stopped)'}</p>
        </div>
        <button type="button" aria-expanded={showLogs} aria-label={`${showLogs ? 'Hide' : 'Show'} output of ${server.name}`} onClick={() => setShowLogs(value => !value)} className={button}>{showLogs ? 'Hide output' : 'Output'}</button>
        <button type="button" onClick={() => stop(server.name)} disabled={stopping || !server.running} aria-label={`Stop ${server.name}`} className={button}>Stop</button>
      </div>
      {showLogs && <pre aria-label={`Output of ${server.name}`} className="m-0 mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-code p-2 font-mono text-2xs text-subtle">{output || 'No output yet.'}</pre>}
    </li>
  );
}

/** The dev servers a chat started: name, address, output and Stop. The address is text; nothing here opens it. */
export function DevServerList({ servers, stopping, stop }: { servers: PreviewInfo[]; stopping: string | null; stop: (name: string) => void }) {
  return (
    <ul aria-label="Dev servers" className="m-0 list-none space-y-1.5 p-0">
      {servers.map(server => <ServerRow key={server.name} server={server} stopping={stopping === server.name} stop={stop} />)}
    </ul>
  );
}
