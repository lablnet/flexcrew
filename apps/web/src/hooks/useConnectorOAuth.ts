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

  /** Sends the browser to the provider; it returns to /oauth/callback. */
  const connect = useCallback(() => run(async () => {
    const { url } = await api.startConnectorOAuth(connectorId, oauthRedirectUri(window.location.origin));
    window.location.assign(url);
  }), [api, connectorId, run]);

  const disconnect = useCallback(() => run(async () => { await api.disconnectConnectorOAuth(connectorId); onUpdated(null); }), [api, connectorId, onUpdated, run]);

  return { busy, error, save, connect, disconnect };
}
