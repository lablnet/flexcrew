/** Minimal localStorage-backed string store, shaped for useSyncExternalStore (see `createPersistedFlag`). */
export function createPersistedString(key: string) {
  const read = (): string | undefined => {
    try { return window.localStorage.getItem(key) ?? undefined; } catch { return undefined; }
  };
  let value = read();
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    get: () => value,
    set: (next: string) => {
      value = next;
      try { window.localStorage.setItem(key, next); } catch { /* storage unavailable: lasts for this session */ }
      listeners.forEach(listener => listener());
    },
  };
}
