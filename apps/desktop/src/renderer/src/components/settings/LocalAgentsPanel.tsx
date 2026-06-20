import { useEffect, useState } from 'react';
import { Button } from '@lablnet/ui';
import { Check, ExternalLink, RefreshCw, Terminal } from 'lucide-react';
import { localAgentCatalog, type LocalAgentId, type SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type { LocalAgentDetection } from '../../../../shared/types/settings.js';

interface LocalAgentsPanelProps {
  snapshot: SettingsSnapshot;
  disabled: boolean;
  onConnect(snapshot: SettingsSnapshot): void;
}

const signIn: Record<LocalAgentId, string> = {
  'codex-cli': 'codex login',
  'claude-cli': 'claude',
  'cursor-cli': 'agent login',
  'antigravity-cli': 'agy',
  'grok-cli': 'grok',
};

export function LocalAgentsPanel({ snapshot, disabled, onConnect }: LocalAgentsPanelProps) {
  const [detection, setDetection] = useState<LocalAgentDetection>();
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState<LocalAgentId>();
  const scan = async () => {
    setScanning(true);
    setError('');
    try { setDetection(await window.agentApi.detectLocalAgents()); }
    catch { setError('Could not check installed agents. Try scanning again.'); }
    finally { setScanning(false); }
  };

  useEffect(() => { void scan(); }, []);

  const connect = async (id: LocalAgentId) => {
    setConnecting(id);
    setError('');
    try { onConnect(await window.agentApi.connectLocalAgent(id)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not connect the local agent.'); }
    finally { setConnecting(undefined); }
  };

  const detected = detection?.agents.filter(agent => agent.path).length;
  return (
    <details className="mb-5 rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.06] p-4">
      <summary className="cursor-pointer font-medium text-white">
        <Terminal className="mr-2 inline h-4 w-4 text-indigo-300" />
        Use an installed agent
        {detected !== undefined && <span className="ml-2 text-xs text-indigo-300">{detected} CLI{detected === 1 ? '' : 's'} found</span>}
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        Use an existing CLI sign-in. FlexCrew sends the conversation to that agent and displays its reply.
        The CLI runs in a temporary folder. FlexCrew enforces workspace access and approvals for the tools it provides.
      </p>
      {detection && <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Desktop app detection">
        {detection.apps.map(app => <span key={app.name} className="rounded-full border border-white/10 px-2 py-1 text-xs text-muted-foreground">
          {app.name} · {app.installed ? 'Found' : 'Not detected'}
        </span>)}
      </div>}
      <div className="grid gap-2 sm:grid-cols-2">
        {localAgentCatalog.map(agent => {
          const path = detection?.agents.find(item => item.id === agent.id)?.path;
          const selected = snapshot.defaultProvider === agent.id;
          return <div className="min-w-0 space-y-2 rounded-xl border border-white/10 bg-surface-sidebar p-3" key={agent.id}>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-sm font-medium text-white">{agent.name}</span>
              <span className="text-xs text-muted-foreground">{path ? (selected ? 'Selected' : 'CLI found') : detection ? 'CLI not found' : 'Checking…'}</span>
            </div>
            {path && <p className="truncate text-xs text-muted-foreground" title={path}>{path}</p>}
            <p className="text-xs text-muted-foreground">Sign in from a terminal with <code>{signIn[agent.id]}</code>. {agent.images ? 'Accepts image attachments.' : 'Text input only.'}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" aria-label={`Use ${agent.name}`} disabled={disabled || !!connecting || !path || selected} onClick={() => void connect(agent.id)}>
                {selected ? <><Check className="mr-1 h-3 w-3" />In use</> : connecting === agent.id ? 'Checking CLI…' : 'Use this CLI'}
              </Button>
              <Button variant="outline" onClick={() => void window.agentApi.openLocalAgentHelp(agent.id)}>
                <ExternalLink className="mr-1 h-3 w-3" />Setup guide
              </Button>
            </div>
          </div>;
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {detection?.platform === 'win32'
          ? 'If a CLI is missing, add the folder containing its executable to your user Path in Windows Environment Variables, then restart FlexCrew.'
          : 'If a CLI is missing, install it into ~/.local/bin or add its bin directory to PATH in ~/.zshrc or ~/.bashrc. If you launch FlexCrew from the app launcher, use ~/.local/bin or launch it from your updated terminal.'}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">Codex CLI and Claude Code can call FlexCrew tools in every mode. Cursor, Antigravity, and Grok Build connections send chat only.</p>
      {error && <p className="mt-2 text-xs text-rose-300" role="alert">{error}</p>}
      <Button className="mt-3" variant="outline" disabled={scanning || !!connecting} onClick={() => void scan()}>
        <RefreshCw className="mr-2 h-3 w-3" />{scanning ? 'Scanning…' : 'Scan again'}
      </Button>
    </details>
  );
}
