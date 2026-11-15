import { useEffect, useRef } from 'react';
import { createDebouncedSaver, type DebouncedSaver } from '../lib/debouncedSaver.js';

/**
 * Debounced, serialised saving for editors. The latest `save` is always used, pending edits are
 * written when the component unmounts, and a create in flight finishes before the next save runs.
 */
export function useDebouncedSave<T>(save: (value: T) => Promise<void>, onError: (error: unknown) => void, delayMs = 450): DebouncedSaver<T>['schedule'] {
  const saveRef = useRef(save);
  const errorRef = useRef(onError);
  saveRef.current = save;
  errorRef.current = onError;
  const saver = useRef<DebouncedSaver<T> | null>(null);
  if (saver.current === null) {
    saver.current = createDebouncedSaver<T>({ save: (v) => saveRef.current(v), onError: (e) => errorRef.current(e), delayMs });
  }
  useEffect(() => {
    const instance = saver.current;
    return () => { void instance?.dispose(); };
  }, []);
  return saver.current.schedule;
}
