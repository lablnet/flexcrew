import { Server } from 'lucide-react';
import type { PreviewInfo } from '@flexcrew/core/services/preview/DevServerManager.js';

/** The dev servers a chat started: name, address, and Stop. The address is copied text, never opened by a click here. */
export function DevServerList({ servers, stopping, stop }: { servers: PreviewInfo[]; stopping: string | null; stop: (name: string) => void }) {
  return (
    <ul aria-label="Dev servers" className="m-0 list-none space-y-1.5 p-0">
      {servers.map(server => (
        <li key={server.name} className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          <Server size={14} className={server.running ? 'shrink-0 text-emerald-400' : 'shrink-0 text-subtle'} />
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate text-xs font-medium text-white">{server.name}</p>
            <p className="m-0 truncate font-mono text-2xs text-subtle" title={server.url}>{server.url}{server.running ? '' : ' (stopped)'}</p>
          </div>
          <button type="button" onClick={() => stop(server.name)} disabled={stopping === server.name || !server.running} aria-label={`Stop ${server.name}`}
            className="cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-2xs text-white transition hover:bg-white/[0.1] disabled:cursor-default disabled:opacity-40">Stop</button>
        </li>
      ))}
    </ul>
  );
}
