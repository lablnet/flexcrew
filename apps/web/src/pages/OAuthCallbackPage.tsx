import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { InlineError } from '@flexcrew/ui';
import { useApi } from '../hooks/useApi.js';
import { errorMessage } from '../hooks/useAsync.js';
import { readOAuthCallback } from '../lib/oauthRedirect.js';

/** Where a connector's sign-in returns to: hands the code to the server, then goes back to Settings → Connectors. */
export function OAuthCallbackPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const { code, state, error: providerError } = readOAuthCallback(window.location.search);
    if (providerError || !code || !state) { setError(providerError ?? 'The sign-in did not return a code.'); return; }
    api.finishConnectorOAuth(code, state)
      .then(() => navigate('/settings?section=connectors', { replace: true }))
      .catch((e) => setError(errorMessage(e)));
  }, [api, navigate]);

  return (
    <div className="mx-auto max-w-md space-y-3 p-8 text-sm text-white">
      {error ? <><InlineError message={error} /><a href="/settings?section=connectors" className="text-brand-lighter">Back to Connectors</a></> : <p>Finishing the connection…</p>}
    </div>
  );
}
