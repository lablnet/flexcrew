import { useState } from 'react';
import { Check, Lock, Plug, Plus, Trash2 } from 'lucide-react';
import { InlineError, Skeleton } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage, useLoader } from '../../hooks/useAsync.js';
import { ConnectorOAuthForm } from './ConnectorOAuthForm.js';

const PRESETS: ReadonlyArray<{ name: string; transport: 'http' | 'sse'; url: string; hint: string }> = [
  { name: 'GitHub MCP', transport: 'http', url: 'https://api.githubcopilot.com/mcp/', hint: 'Repos, PRs, issues, code search' },
  { name: 'Linear MCP', transport: 'sse', url: 'https://mcp.linear.app/sse', hint: 'Issues, projects, cycles' },
  { name: 'Notion MCP', transport: 'http', url: 'https://mcp.notion.com/mcp', hint: 'Pages, databases, search' },
];

/** Settings → Connectors: Postgres-backed HTTP/SSE MCP connectors with encrypted tokens. */
export function WebConnectorsSection() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listConnectors(), [api]);
  const items = data ?? [];
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [transport, setTransport] = useState<'http' | 'sse'>('http');
  const [actionError, setActionError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, string>>({});
  const [oauthOpen, setOauthOpen] = useState<string | null>(null);

  const probe = async (id: string) => {
    setTestResult((prev) => ({ ...prev, [id]: 'Testing…' }));
    try {
      const res = await api.testConnector(id);
      setTestResult((prev) => ({ ...prev, [id]: res.ok ? `Connected (${res.tools.length} tools)` : `HTTP ${res.status}` }));
    } catch (e) {
      setTestResult((prev) => ({ ...prev, [id]: errorMessage(e) }));
    }
  };

  const add = async (entry: { name: string; transport: 'http' | 'sse'; url: string; secret?: string }) => {
    if (!entry.name.trim() || !entry.url.trim()) return;
    setActionError(null);
    try {
      const created = await api.createConnector({
        name: entry.name.trim(),
        url: entry.url.trim(),
        transport: entry.transport,
        ...(entry.secret?.trim() ? { secret: entry.secret.trim() } : {}),
      });
      setData([created, ...items]);
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };

  const toggle = async (id: string, enabled: boolean) => {
    setActionError(null);
    try {
      const updated = await api.updateConnector(id, { enabled: !enabled });
      setData(items.map((x) => x.id === id ? updated : x));
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };

  const remove = async (id: string) => {
    setActionError(null);
    try {
      await api.deleteConnector(id);
      setData(items.filter((x) => x.id !== id));
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <Plug className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Connectors & MCP</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Connect remote HTTP/SSE MCP servers. Optional auth tokens are encrypted at rest on the server.
          </p>
        </div>
      </div>

      {(actionError ?? error) && <InlineError message={(actionError ?? error)!} />}

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3">
        <h3 className="m-0 text-sm font-semibold text-white">Add remote MCP server</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. GitHub)"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..."
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Optional Bearer token / API key (encrypted)"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <div className="flex gap-2">
            <select value={transport} onChange={(e) => setTransport(e.target.value === 'sse' ? 'sse' : 'http')}
              className="rounded-lg border border-white/10 bg-surface-input px-2.5 py-2 text-sm text-white outline-none">
              <option value="http">HTTP</option>
              <option value="sse">SSE</option>
            </select>
            <button type="button" onClick={() => { void add({ name, url, transport, secret }); setName(''); setUrl(''); setSecret(''); }}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 bg-brand px-3 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="m-0 text-xs font-medium uppercase tracking-wide text-subtle-dim">Quick presets</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {PRESETS.map((preset) => {
            const added = items.some((i) => i.url === preset.url);
            return (
              <div key={preset.name} className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                <div>
                  <p className="m-0 text-sm font-medium text-white">{preset.name}</p>
                  <p className="m-0 mt-0.5 text-xs text-subtle">{preset.hint}</p>
                </div>
                <button type="button" disabled={added} onClick={() => void add(preset)}
                  className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-50">
                  {added ? <><Check className="h-3.5 w-3.5 text-emerald-400" /> Added</> : <><Plus className="h-3.5 w-3.5" /> Connect</>}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {loading ? <Skeleton /> : items.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
          <div className="divide-y divide-white/[0.06]">
            {items.map((item) => (
              <div key={item.id}>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="m-0 flex items-center gap-1.5 truncate text-sm font-medium text-white">
                    <span>{item.name}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-2xs uppercase text-subtle">{item.transport}</span>
                    {(item.hasSecret || item.oauth === 'connected') && <Lock className="h-3 w-3 text-emerald-400" />}
                  </p>
                  <p className="m-0 truncate font-mono text-xs text-subtle-dim">{item.url}</p>
                  {testResult[item.id] && <p className="m-0 mt-0.5 text-2xs text-brand-lighter">{testResult[item.id]}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => setOauthOpen(oauthOpen === item.id ? null : item.id)}
                    className="cursor-pointer rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10">
                    OAuth
                  </button>
                  <button type="button" onClick={() => void probe(item.id)}
                    className="cursor-pointer rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10">
                    Test
                  </button>
                  <input type="checkbox" aria-label={`Enable ${item.name}`} checked={item.enabled}
                    onChange={() => void toggle(item.id, item.enabled)}
                    className="h-4 w-4 accent-brand" />
                  <button type="button" aria-label={`Remove ${item.name}`} onClick={() => void remove(item.id)}
                    className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:bg-red-500/15 hover:text-red-300">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {oauthOpen === item.id && <ConnectorOAuthForm connector={item} onUpdated={(c) => c && setData(items.map((x) => x.id === c.id ? c : x))} onReload={() => void reload()} />}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
