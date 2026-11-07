import { useCallback, useState } from 'react';
import type { ConnectorRecord, OAuthConfigInput } from '../lib/types.js';
import { oauthRedirectUri } from '../lib/oauthRedirect.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

/** OAuth setup for one connector: save the provider's endpoints and client, then send the browser to sign in. */
export function useConnectorOAuth(connectorId: string, onUpdated: (connector: ConnectorRecord | null) => void) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, []);

  const save = useCallback((input: OAuthConfigInput) => run(async () => { onUpdated(await api.saveConnectorOAuth(connectorId, input)); }), [api, connectorId, onUpdated, run]);

  /**
   * Asks the server to find the provider's settings and register a client. Returns endpoints to prefill the form
   * when the provider has no automatic registration.
   */
  const discover = useCallback(async (): Promise<{ authUrl: string; tokenUrl: string; scope?: string } | null> => {
    let found: { authUrl: string; tokenUrl: string; scope?: string } | null = null;
    await run(async () => {
      const result = await api.discoverConnectorOAuth(connectorId, oauthRedirectUri(window.location.origin));
      if (result.registered) onUpdated(result.connector); else found = { authUrl: result.authUrl, tokenUrl: result.tokenUrl, ...(result.scope ? { scope: result.scope } : {}) };
    });
    return found;
  }, [api, connectorId, onUpdated, run]);

  /** Sends the browser to the provider; it returns to /oauth/callback. */
  const connect = useCallback(() => run(async () => {
    const { url } = await api.startConnectorOAuth(connectorId, oauthRedirectUri(window.location.origin));
    window.location.assign(url);
  }), [api, connectorId, run]);

  const disconnect = useCallback(() => run(async () => { await api.disconnectConnectorOAuth(connectorId); onUpdated(null); }), [api, connectorId, onUpdated, run]);

  return { busy, error, save, discover, connect, disconnect };
}
