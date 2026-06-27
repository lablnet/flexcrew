/** Minimal localStorage-backed boolean store, shaped for useSyncExternalStore. */
export function createPersistedFlag(key: string, fallback: boolean) {
  const read = (): boolean => {
    try { const v = window.localStorage.getItem(key); return v === null ? fallback : v === 'true'; } catch { return fallback; }
  };
  let value = read();
  const listeners = new Set<() => void>();
  return {
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    get: () => value,
    set: (next: boolean) => {
      value = next;
      try { window.localStorage.setItem(key, String(next)); } catch { /* storage unavailable: lasts for this session */ }
      listeners.forEach(l => l());
    },
  };
}
