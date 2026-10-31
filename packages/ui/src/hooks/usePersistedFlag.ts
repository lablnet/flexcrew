import { useCallback, useState } from 'react';

/** Small boolean preference persisted in localStorage, safe under SSR or restricted storage. */
export function usePersistedFlag(key: string, defaultValue: boolean): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    if (typeof window === 'undefined') return defaultValue;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      return defaultValue;
    } catch {
      return defaultValue;
    }
  });

  const update = useCallback((next: boolean) => {
    setValue(next);
    try { window.localStorage.setItem(key, String(next)); } catch { /* ignore */ }
  }, [key]);

  return [value, update];
}
