import { useCallback, type KeyboardEvent, type SetStateAction } from 'react';
import { isAddToTurnKey, isSendNowKey, type QueuedMessage } from './messageQueue.js';
import type { MessageQueueApi } from './useMessageQueue.js';

/** Sends a composer's draft. Returns `false` when the message was not accepted, so the draft is kept. */
export type ComposerSender<A = unknown> = (text: string, attachments: A[]) => void | boolean;

interface QueueingComposerOptions<A> {
  queue: Pick<MessageQueueApi<A>, 'sendNow' | 'remove'> & Partial<Pick<MessageQueueApi<A>, 'addToTurn' | 'steerAvailable'>>;
  setText(value: SetStateAction<string>): void;
  /** Submit the draft, through `sender` when given. */
  submit(sender?: ComposerSender<A>): unknown;
  /** The composer's normal key handling (Enter sends or queues). */
  baseKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void;
  focus(): void;
}

const WAITING_PLACEHOLDER = 'Write your next message… it will be sent when FlexCrew is ready';
const QUEUE_HINT = 'Add to queue (Enter) · Send now (⌘/Ctrl+Enter)';
const QUEUE_HINT_WITH_STEERING = 'Add to queue (Enter) · Add to this turn (⌥/Alt+Enter) · Send now (⌘/Ctrl+Enter)';

/**
 * Queue behaviour shared by every composer: ⌘/Ctrl+Enter sends ahead of the queue, and a
 * waiting message can be pulled back into the draft for editing.
 */
export function useQueueingComposer<A = unknown>({ queue, setText, submit, baseKeyDown, focus }: QueueingComposerOptions<A>) {
  const { sendNow, remove, addToTurn } = queue;
  const canAddToTurn = !!queue.steerAvailable && !!addToTurn;

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.defaultPrevented) return;
    if (isSendNowKey(event) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit(sendNow);
      return;
    }
    // Where the host can add to a running turn; elsewhere the key keeps its normal meaning.
    if (canAddToTurn && isAddToTurnKey(event) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit(addToTurn);
      return;
    }
    baseKeyDown(event);
  }, [submit, sendNow, addToTurn, canAddToTurn, baseKeyDown]);

  /** Take a waiting message out of the queue and put its text ahead of whatever is being typed. */
  const editQueued = useCallback((message: QueuedMessage) => {
    remove(message.id);
    setText(draft => (draft.trim() ? `${message.text}\n${draft}` : message.text));
    focus();
  }, [remove, setText, focus]);

  return { onKeyDown, editQueued, waitingPlaceholder: WAITING_PLACEHOLDER, queueHint: canAddToTurn ? QUEUE_HINT_WITH_STEERING : QUEUE_HINT };
}
