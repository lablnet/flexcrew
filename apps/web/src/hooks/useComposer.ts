import { useCallback, useRef, useState, type KeyboardEvent } from 'react';
import { useQueueingComposer, type ComposerSender, type MessageQueueApi } from '@flexcrew/ui';

interface ComposerOptions<A> {
  /** Sends or queues the draft. Returning `false` keeps the draft (the message was not accepted). */
  onSend: ComposerSender<A>;
  /** Used for ⌘/Ctrl+Enter (send ahead of the queue) and for editing a waiting message. */
  queue: Pick<MessageQueueApi<A>, 'sendNow' | 'remove'>;
  disabled: boolean;
  hasAttachments?: boolean;
}

/**
 * Draft text and keyboard behaviour for the message box: Enter sends (or queues while FlexCrew
 * is working), ⌘/Ctrl+Enter sends ahead of the queue, Shift+Enter adds a line.
 */
export function useComposer<A>({ onSend, queue, disabled, hasAttachments = false }: ComposerOptions<A>) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = (text.trim().length > 0 || hasAttachments) && !disabled;

  const submit = useCallback((sender: ComposerSender<A> = onSend) => {
    if (!canSend) return;
    // Attachments are owned by the page, which adds them to whatever is sent.
    if (sender(text.trim(), []) === false) return;
    setText('');
  }, [canSend, onSend, text]);

  const sendOnEnter = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Ignore Enter while an IME is composing (e.g. Japanese input) so it can confirm a candidate.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }, [submit]);

  const queueing = useQueueingComposer<A>({ queue, setText, submit, baseKeyDown: sendOnEnter, focus: () => ref.current?.focus() });

  return {
    text, setText, ref, canSend, submit,
    onKeyDown: queueing.onKeyDown,
    editQueued: queueing.editQueued,
    waitingPlaceholder: queueing.waitingPlaceholder,
    queueHint: queueing.queueHint,
  };
}
