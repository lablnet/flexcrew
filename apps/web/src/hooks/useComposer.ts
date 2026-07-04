import { useCallback, useRef, useState, type KeyboardEvent } from 'react';

/** Draft text and keyboard behaviour for the message box: Enter sends, Shift+Enter adds a line. */
export function useComposer(onSend: (text: string) => void, disabled: boolean, hasAttachments = false) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = (text.trim().length > 0 || hasAttachments) && !disabled;

  const submit = useCallback(() => {
    if (!canSend) return;
    onSend(text.trim());
    setText('');
  }, [canSend, onSend, text]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Ignore Enter while an IME is composing (e.g. Japanese input) so it can confirm a candidate.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return { text, setText, ref, canSend, submit, onKeyDown };
}
