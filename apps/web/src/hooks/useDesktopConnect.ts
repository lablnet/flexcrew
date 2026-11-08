import { useCallback, useMemo, useState } from 'react';
import { desktopCallbackUrl, parseConnectRequest } from '../lib/desktopConnect.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

/** The signed-in half of "Continue in browser": ask the server for a one-time code, then hand it to the app. */
export function useDesktopConnect(search: string) {
  const api = useApi();
  const request = useMemo(() => parseConnectRequest(search), [search]);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'cancelled'>('idle');
  const [error, setError] = useState<string | null>(null);

  const approve = useCallback(async () => {
    if (!request) return;
    setStatus('working'); setError(null);
    try {
      const { code } = await api.authorizeDesktop(request.challenge);
      window.location.assign(desktopCallbackUrl(code, request.state));
      setStatus('done');
    } catch (e) { setError(errorMessage(e)); setStatus('idle'); }
  }, [api, request]);

  return { valid: request !== null, status, error, approve, cancel: () => setStatus('cancelled') };
}
