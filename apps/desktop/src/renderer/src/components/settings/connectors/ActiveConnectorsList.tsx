import { Button } from '@lablnet/ui';
import type { IntegrationSnapshot } from '../../../../../shared/types/settings.js';

type Server = IntegrationSnapshot['servers'][number];

export function ActiveConnectorsList({
  servers,
  blocked,
  onEdit,
  onRemove,
  onAddConnector,
  onAuthenticate,
}: {
  servers: Server[];
  blocked: boolean;
  onEdit: (server: Server) => void;
  onRemove: (name: string, scope: 'global' | 'local') => void;
  onAddConnector: () => void;
  onAuthenticate: (name: string, disconnect?: boolean) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-white">Active Connections</h3>
        <Button variant="primary" size="sm" disabled={blocked} onClick={onAddConnector}>
          Add connector
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Connections load in the background, up to five at a time. Newly connected tools are
        available on the next turn.
      </p>

      {!servers.length && (
        <div className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-muted-foreground text-center">
          No connections yet. Select a connector from the catalog below or add a custom server.
        </div>
      )}

      {servers.map((s) => (
        <div key={s.name} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h4 className="text-sm font-medium text-white">{s.name}</h4>
              <p className="mt-1 break-all text-xs text-muted-foreground">
                {s.transport.toUpperCase()} ·{' '}
                {s.scope === 'local'
                  ? 'Project-local override'
                  : 'Global (all workspaces)'}{' '}
                · {s.url ?? s.command}
              </p>
            </div>
            <span
              className={`text-xs ${
                s.connected
                  ? 'text-emerald-300'
                  : s.failed
                    ? 'text-rose-300'
                    : 'text-muted-foreground'
              }`}
            >
              {s.connected
                ? `Connected · ${s.tools} tools`
                : s.failed
                  ? 'Connection failed · check configuration'
                  : s.status === 'queued'
                    ? 'Queued'
                    : s.status === 'connecting'
                      ? 'Connecting…'
                      : 'Disconnected'}
            </span>
          </div>

          <div className="mt-4 flex gap-2">
            {s.oauth && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={blocked}
                  onClick={() => onAuthenticate(s.name)}
                >
                  Sign in / reconnect
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={blocked}
                  onClick={() => onAuthenticate(s.name, true)}
                >
                  Disconnect account
                </Button>
              </>
            )}
            <Button variant="outline" size="sm" disabled={blocked} onClick={() => onEdit(s)}>
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={blocked}
              onClick={() => onRemove(s.name, s.scope)}
            >
              Remove
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
