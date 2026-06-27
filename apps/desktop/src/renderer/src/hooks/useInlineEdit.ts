import { useCallback, useState } from 'react';

/**
 * Inline text editing state: start with the current value, then commit or cancel.
 * `onCommit` only fires when the trimmed value changed.
 */
export function useInlineEdit(value: string, onCommit: (next: string) => void) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const start = useCallback(() => { setDraft(value); setEditing(true); }, [value]);
  const cancel = useCallback(() => setEditing(false), []);
  const commit = useCallback(() => {
    setEditing(false);
    const next = draft.trim();
    if (next !== value.trim()) onCommit(next);
  }, [draft, value, onCommit]);

  return { editing, draft, setDraft, start, commit, cancel };
}
