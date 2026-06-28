import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

/**
 * `useState` whose setter is a no-op once the component has unmounted, for state
 * written after an awaited IPC call. The setter is stable across renders.
 */
export function useGuardedState<T>(initial: T | (() => T)) {
  const [value, setValue] = useState<T>(initial);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const setGuarded = useCallback((next: SetStateAction<T>) => {
    if (mounted.current) setValue(next);
  }, []);
  return [value, setGuarded] as const;
}
