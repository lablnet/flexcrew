import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '../lib/api.js';

export const errorMessage = (error: unknown): string =>
  error instanceof ApiRequestError || error instanceof Error ? error.message : 'Something went wrong';

/** Loads data on mount (and on `reload`), exposing loading and error state. Ignores results that arrive after unmount. */
export function useLoader<T>(load: () => Promise<T>, deps: readonly unknown[]): {
  data: T | null; loading: boolean; error: string | null; reload: () => Promise<void>; setData: (value: T | null) => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await load();
      if (alive.current) setData(result);
    } catch (e) {
      if (alive.current) setError(errorMessage(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, deps);

  useEffect(() => { void run(); }, [run]);
  return { data, loading, error, reload: run, setData };
}
