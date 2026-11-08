import { useCallback, useEffect, useState } from 'react';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

/** The user's GitHub token: write-only, only the last four characters are ever shown. */
export function useGithubToken() {
  const api = useApi();
  const [last4, setLast4] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.githubToken().then((s) => setLast4(s.last4)).catch(() => undefined); }, [api]);
  const save = useCallback(async (token: string) => { setError(null); try { setLast4((await api.saveGithubToken(token)).last4); } catch (e) { setError(errorMessage(e)); } }, [api]);
  const remove = useCallback(async () => { setError(null); try { await api.removeGithubToken(); setLast4(null); } catch (e) { setError(errorMessage(e)); } }, [api]);
  return { connected: last4 !== null, last4, error, save, remove };
}
