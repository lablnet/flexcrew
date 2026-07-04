import { useCallback, useState } from 'react';
import type { ProviderId, ProviderKeyView } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export interface ProviderKeysApi {
  keys: ProviderKeyView[];
  loading: boolean;
  error: string | null;
  busy: ProviderId | null;
  save: (provider: ProviderId, input: { apiKey?: string; baseUrl?: string }) => Promise<boolean>;
  remove: (provider: ProviderId) => Promise<void>;
}

/** The user's saved model providers (BYOK). Keys are write-only: the server never returns them. */
export function useProviderKeys(): ProviderKeysApi {
  const api = useApi();
  const { data, loading, error, reload } = useLoader(() => api.listKeys(), [api]);
  const [busy, setBusy] = useState<ProviderId | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const save = useCallback(async (provider: ProviderId, input: { apiKey?: string; baseUrl?: string }) => {
    setBusy(provider); setActionError(null);
    try { await api.saveKey(provider, input); await reload(); return true; }
    catch (e) { setActionError(errorMessage(e)); return false; }
    finally { setBusy(null); }
  }, [api, reload]);

  const remove = useCallback(async (provider: ProviderId) => {
    setBusy(provider); setActionError(null);
    try { await api.deleteKey(provider); await reload(); }
    catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(null); }
  }, [api, reload]);

  return { keys: data ?? [], loading, error: actionError ?? error, busy, save, remove };
}
