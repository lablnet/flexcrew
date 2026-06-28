import { useCallback, useState } from 'react';

/**
 * Draft state for the "type while on a call" box in the transcript drawer.
 * Blank drafts are ignored; a sent draft clears the field.
 */
export function useCallTypedMessage(send: (text: string) => void) {
  const [draft, setDraft] = useState('');
  const canSend = draft.trim().length > 0;

  const submit = useCallback(() => {
    if (!draft.trim()) return;
    send(draft);
    setDraft('');
  }, [draft, send]);

  return { draft, setDraft, canSend, submit };
}

export type CallTypedMessage = ReturnType<typeof useCallTypedMessage>;
