import { useCallback, useMemo, useState } from 'react';

/**
 * Open/closed state for a fixed set of dialogs and overlays, with stable `open` and `close` callbacks per
 * name (so a child that receives `close.changes` does not see a new function on every render).
 */
export function useOverlayFlags<K extends string>(names: readonly K[]) {
  const [flags, setFlags] = useState<Record<K, boolean>>(() => Object.fromEntries(names.map(name => [name, false])) as Record<K, boolean>);
  const set = useCallback((name: K, value: boolean) => setFlags(current => (current[name] === value ? current : { ...current, [name]: value })), []);
  const open = useMemo(() => Object.fromEntries(names.map(name => [name, () => set(name, true)])) as Record<K, () => void>, [names, set]);
  const close = useMemo(() => Object.fromEntries(names.map(name => [name, () => set(name, false)])) as Record<K, () => void>, [names, set]);
  return { flags, open, close };
}
