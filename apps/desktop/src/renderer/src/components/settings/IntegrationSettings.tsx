import { useState } from 'react';
import { Button } from '@lablnet/ui';
import { useIntegrationSettings } from '../../hooks/useIntegrationSettings.js';
import { settingsInputClass } from './ProviderSettings.js';
import type { IntegrationSnapshot, McpSettingsInput } from '../../../../shared/types/settings.js';

type Server = IntegrationSnapshot['servers'][number];

function McpEditor({ server, revision, busy, onSave, onCancel, onDirty }: {
  server?: Server; revision: string; busy: boolean;
  onSave: (input: McpSettingsInput) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const [name, setName] = useState(server?.name ?? '');
  const [scope, setScope] = useState<'global' | 'local'>(server?.scope ?? 'global');
  const [transport, setTransport] = useState<'stdio' | 'http' | 'sse'>(server?.transport ?? 'http');
  const [command, setCommand] = useState(server?.command ?? '');
  const [args, setArgs] = useState(JSON.stringify(server?.args ?? []));
  const [cwd, setCwd] = useState(server?.cwd ?? '');
  const [url, setUrl] = useState(server?.url ?? '');
  const [secrets, setSecrets] = useState('');
  const [error, setError] = useState('');
  const submit = () => {
    try {
      const parsedArgs = JSON.parse(args);
      if (!Array.isArray(parsedArgs) || parsedArgs.some(a => typeof a !== 'string')) throw new Error('Arguments must be a JSON array of strings.');
      const parsedSecrets = secrets.trim() ? JSON.parse(secrets) : undefined;
      if (parsedSecrets && (Array.isArray(parsedSecrets) || typeof parsedSecrets !== 'object' || Object.values(parsedSecrets).some(v => typeof v !== 'string'))) throw new Error('Credentials must be a JSON object with string values.');
      onSave({ name, scope, transport, command, args: parsedArgs, cwd, url, secrets: parsedSecrets, revision });
    } catch (e) { setError(e instanceof Error ? e.message : 'Invalid configuration.'); }
  };
  return <fieldset disabled={busy} onChange={() => onDirty(true)} className="space-y-4 rounded-2xl border border-indigo-500/30 p-5">
    <legend className="px-2 text-white">{server ? 'Edit connection' : 'Add connection'}</legend>
    <label className="block space-y-2 text-sm text-muted-foreground">Name<input className={settingsInputClass} value={name} disabled={!!server} onChange={e => setName(e.target.value)} /></label>
    <div className="grid grid-cols-2 gap-3">
      <label className="block space-y-2 text-sm text-muted-foreground">Scope<select className={settingsInputClass} value={scope} disabled={!!server} onChange={e => setScope(e.target.value as typeof scope)}><option value="global">User configuration for this project</option><option value="local">Project-local override</option></select></label>
      <label className="block space-y-2 text-sm text-muted-foreground">Transport<select className={settingsInputClass} value={transport} onChange={e => setTransport(e.target.value as typeof transport)}><option value="http">HTTP</option><option value="sse">SSE</option><option value="stdio">Local executable</option></select></label>
    </div>
    {transport === 'stdio' ? <>
      <label className="block space-y-2 text-sm text-muted-foreground">Executable<input className={settingsInputClass} value={command} onChange={e => setCommand(e.target.value)} placeholder="npx" /></label>
      <label className="block space-y-2 text-sm text-muted-foreground">Arguments (JSON array)<input className={settingsInputClass} value={args} onChange={e => setArgs(e.target.value)} /></label>
      <label className="block space-y-2 text-sm text-muted-foreground">Working directory (optional)<input className={settingsInputClass} value={cwd} onChange={e => setCwd(e.target.value)} /></label>
      <p className="text-xs text-amber-300">Saving and connecting will run this executable on your computer.</p>
    </> : <label className="block space-y-2 text-sm text-muted-foreground">Server URL<input className={settingsInputClass} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://service.example/mcp" /></label>}
    <details><summary className="cursor-pointer text-sm text-muted-foreground">{transport === 'stdio' ? 'Environment variables' : 'Authentication headers'}</summary>
      <p className="my-2 text-xs text-muted-foreground">{server?.secretNames.length ? `Saved fields: ${server.secretNames.join(', ')}. ` : ''}Leave blank to preserve existing values. Enter a JSON object to replace all fields, or {'{}'} to clear them. Values are encrypted.</p>
      <textarea aria-label="Connection credentials" autoComplete="off" spellCheck={false} className={settingsInputClass} value={secrets} onChange={e => setSecrets(e.target.value)} placeholder={'{"Authorization":"Bearer your-token"}'} />
    </details>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    <div className="flex gap-2"><Button variant="primary" onClick={submit}>Save & connect</Button><Button variant="outline" onClick={onCancel}>Cancel</Button></div>
  </fieldset>;
}

export function IntegrationSettings({ section, disabled, onDirty }: { section: 'plugins' | 'connectors' | 'mcp'; disabled?: boolean; onDirty: (dirty: boolean) => void }) {
  const { snapshot, busy, error, run } = useIntegrationSettings();
  const [editing, setEditing] = useState<Server | 'new' | null>(null);
  const title = section === 'plugins' ? 'Plugins' : section === 'connectors' ? 'Connectors' : 'MCP servers';
  const blocked = busy || disabled;
  const servers = snapshot?.servers.filter(s => section !== 'connectors' || s.transport !== 'stdio') ?? [];
  return <div className="space-y-5">
    <div><h2 className="text-xl font-semibold text-white">{title}</h2><p className="mt-2 text-sm text-muted-foreground">{section === 'plugins' ? 'Manage installed plugins and their tools, skills, and commands.' : section === 'connectors' ? 'Remote services connected through MCP. Each connection shares its configuration with MCP servers.' : 'Connect local tools and remote services using the Model Context Protocol.'}</p></div>
    {snapshot && <p className="break-all text-xs text-muted-foreground">Workspace: {snapshot.projectRoot}</p>}
    <div className="flex gap-2"><Button variant="outline" disabled={blocked} onClick={() => void run(() => window.agentApi.reloadIntegrations())}>Reload integrations</Button>
      {section === 'plugins' && <Button variant="primary" disabled={blocked} onClick={() => void run(() => window.agentApi.addPluginDirectory())}>Add plugin folder</Button>}
      {section !== 'plugins' && <Button variant="primary" disabled={blocked || !snapshot} onClick={() => { setEditing('new'); onDirty(true); }}>Add {section === 'connectors' ? 'connector' : 'server'}</Button>}
    </div>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {section === 'plugins' ? <div className="space-y-3">
      {snapshot?.plugins.length === 0 && <div className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-muted-foreground">No plugins installed. Add a plugin to your project’s .flexcrew/plugins folder, then reload.</div>}
      {snapshot?.plugins.map(p => <div key={p.root} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="flex items-center justify-between gap-4"><div><h3 className="text-sm font-medium text-white">{p.name} {p.version && <span className="text-muted-foreground">{p.version}</span>}</h3><p className="mt-1 text-xs text-muted-foreground">{p.description ?? `${p.tools} tools · ${p.skills} skills`}</p></div>
          <Button variant="outline" disabled={blocked} onClick={() => void run(() => window.agentApi.togglePlugin(p.root, !p.enabled, snapshot.revision))}>{p.enabled ? 'Disable' : 'Enable'}</Button></div><p className="mt-3 break-all text-xs text-muted-foreground">{p.root}</p>
      </div>)}
    </div> : <>
      {editing && snapshot && <McpEditor key={editing === 'new' ? 'new' : editing.name} server={editing === 'new' ? undefined : editing} revision={snapshot.revision} busy={!!blocked} onDirty={onDirty}
        onCancel={() => { setEditing(null); onDirty(false); }} onSave={input => void run(async () => {
          const next = await window.agentApi.saveMcpServer(input); setEditing(null); onDirty(false); return next;
        })} />}
      {snapshot && !servers.length && <div className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-muted-foreground">No connections yet. Add a server URL or local executable to get started.</div>}
      {servers.map(s => <div key={s.name} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="flex items-center justify-between gap-4"><h3 className="text-sm font-medium text-white">{s.name}</h3><span className={`text-xs ${s.connected ? 'text-emerald-300' : s.failed ? 'text-rose-300' : 'text-muted-foreground'}`}>{s.connected ? `Connected · ${s.tools} tools` : s.failed ? 'Connection failed · check configuration' : 'Disconnected'}</span></div>
        <p className="mt-2 break-all text-xs text-muted-foreground">{s.transport.toUpperCase()} · {s.scope === 'local' ? 'Project-local override' : 'User configuration for this project'} · {s.url ?? s.command}</p>
        <div className="mt-4 flex gap-2"><Button variant="outline" disabled={blocked} onClick={() => { setEditing(s); onDirty(true); }}>Edit</Button><Button variant="outline" disabled={blocked} onClick={() => {
          if (window.confirm(`Remove ${s.name} from ${s.scope} configuration? A definition in another scope may become active.`)) void run(() => window.agentApi.removeMcpServer(s.name, s.scope, snapshot!.revision));
        }}>Remove</Button></div>
      </div>)}
    </>}
  </div>;
}
