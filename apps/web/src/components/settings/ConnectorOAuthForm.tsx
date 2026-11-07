import { useState } from 'react';
import { InlineError } from '@flexcrew/ui';
import { useConnectorOAuth } from '../../hooks/useConnectorOAuth.js';
import type { ConnectorRecord } from '../../lib/types.js';

const field = 'rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand';

/** Provider endpoints, client and the Connect / Disconnect buttons for one connector. */
export function ConnectorOAuthForm({ connector, onUpdated, onReload }: { connector: ConnectorRecord; onUpdated: (c: ConnectorRecord | null) => void; onReload: () => void }) {
  const oauth = useConnectorOAuth(connector.id, (updated) => { if (updated) onUpdated(updated); else onReload(); });
  const [authUrl, setAuthUrl] = useState('');
  const [tokenUrl, setTokenUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [scope, setScope] = useState('');
  const canSave = authUrl.trim() && tokenUrl.trim() && clientId.trim();

  return (
    <div className="space-y-2 border-t border-white/[0.06] bg-white/[0.015] px-4 py-3">
      <p className="m-0 text-xs text-subtle">
        Status: <span className="text-white">{connector.oauth === 'connected' ? 'Connected' : connector.oauth === 'configured' ? 'Ready to connect' : 'Not set up'}</span>.
        Register this redirect address with the provider: <span className="font-mono text-subtle-light">{window.location.origin}/oauth/callback</span>
      </p>
      {oauth.error && <InlineError message={oauth.error} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <input aria-label="Authorization URL" value={authUrl} onChange={(e) => setAuthUrl(e.target.value)} placeholder="Authorization URL" className={field} />
        <input aria-label="Token URL" value={tokenUrl} onChange={(e) => setTokenUrl(e.target.value)} placeholder="Token URL" className={field} />
        <input aria-label="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Client ID" className={field} />
        <input aria-label="Client secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder="Client secret (optional, encrypted)" className={field} />
        <input aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value)} placeholder="Scopes (optional)" className={field} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={oauth.busy} title="Look up the provider's settings and register automatically when it allows it"
          onClick={() => void oauth.discover().then((found) => { if (found) { setAuthUrl(found.authUrl); setTokenUrl(found.tokenUrl); if (found.scope) setScope(found.scope); } })}
          className="cursor-pointer rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-40">Auto-detect</button>
        <button type="button" disabled={oauth.busy || !canSave}
          onClick={() => void oauth.save({ authUrl: authUrl.trim(), tokenUrl: tokenUrl.trim(), clientId: clientId.trim(), ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}), ...(scope.trim() ? { scope: scope.trim() } : {}) }).then(() => setClientSecret(''))}
          className="cursor-pointer rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-40">Save settings</button>
        <button type="button" disabled={oauth.busy || connector.oauth === 'none'} onClick={() => void oauth.connect()}
          className="cursor-pointer rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on disabled:opacity-40">{connector.oauth === 'connected' ? 'Reconnect' : 'Connect'}</button>
        {connector.oauth !== 'none' && (
          <button type="button" disabled={oauth.busy} onClick={() => void oauth.disconnect()}
            className="cursor-pointer rounded-md border border-white/10 bg-transparent px-2.5 py-1 text-xs text-subtle hover:text-white disabled:opacity-40">Remove OAuth</button>
        )}
      </div>
    </div>
  );
}
