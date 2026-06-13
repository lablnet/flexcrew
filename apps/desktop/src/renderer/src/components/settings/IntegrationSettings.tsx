import { Button } from '@lablnet/ui';
import { useIntegrationSettings } from '../../hooks/useIntegrationSettings.js';
import { ConnectorsView } from './connectors/ConnectorsView.js';

export function IntegrationSettings({
  section,
  disabled,
  onDirty,
}: {
  section: 'plugins' | 'connectors' | 'mcp';
  disabled?: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const { snapshot, busy, error, run } = useIntegrationSettings();
  const blocked = busy || disabled;

  if (section === 'connectors' || section === 'mcp') {
    return <ConnectorsView disabled={disabled} onDirty={onDirty} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-white">Plugins</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage installed plugins and their tools, skills, and commands.
        </p>
      </div>

      {snapshot && (
        <p className="break-all text-xs text-muted-foreground">
          Workspace: {snapshot.projectRoot}
        </p>
      )}

      <div className="flex gap-2">
        <Button variant="outline" disabled={blocked} onClick={() => void run(() => window.agentApi.reloadIntegrations())}>
          Reload integrations
        </Button>
        <Button variant="primary" disabled={blocked} onClick={() => void run(() => window.agentApi.addPluginDirectory())}>
          Add plugin folder
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}

      <div className="space-y-3">
        {snapshot?.plugins.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-muted-foreground">
            No plugins installed. Add a plugin to your project’s .flexcrew/plugins folder, then reload.
          </div>
        )}
        {snapshot?.plugins.map(p => (
          <div key={p.root} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium text-white">
                  {p.name} {p.version && <span className="text-muted-foreground">{p.version}</span>}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {p.description ?? `${p.tools} tools · ${p.skills} skills`}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={blocked}
                onClick={() =>
                  void run(() => window.agentApi.togglePlugin(p.root, !p.enabled, snapshot.revision))
                }
              >
                {p.enabled ? 'Disable' : 'Enable'}
              </Button>
            </div>
            <p className="mt-3 break-all text-xs text-muted-foreground">{p.root}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
