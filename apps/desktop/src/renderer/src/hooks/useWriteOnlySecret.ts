import { useCallback, useState } from 'react';

/**
 * A key typed into Settings that is sent once with the save and never read back: the field holds
 * only what the user typed in this visit, "remove" and a new key exclude each other, and both are
 * cleared once a save succeeds. `markChanged` tells the settings draft there is something to save.
 */
export function useWriteOnlySecret(markChanged: () => void) {
  const [value, setValueText] = useState('');
  const [remove, setRemoveFlag] = useState(false);

  const setValue = useCallback((next: string) => {
    setValueText(next);
    if (next) setRemoveFlag(false);
    markChanged();
  }, [markChanged]);

  const setRemove = useCallback((next: boolean) => {
    setRemoveFlag(next);
    if (next) setValueText('');
    markChanged();
  }, [markChanged]);

  /** Forget what was typed, after a successful save. */
  const reset = useCallback(() => {
    setValueText('');
    setRemoveFlag(false);
  }, []);

  /** What to send with the save: the new key (trimmed), or undefined to keep the saved one. */
  const typed = value.trim() || undefined;
  return { value, setValue, remove, setRemove, reset, typed };
}
