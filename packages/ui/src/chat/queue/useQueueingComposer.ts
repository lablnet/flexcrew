import { useCallback, type KeyboardEvent, type SetStateAction } from 'react';
import { isAddToTurnKey, isSendNowKey, type QueuedMessage } from './messageQueue.js';
import type { MessageQueueApi } from './useMessageQueue.js';

/** Sends a composer's draft. Returns `false` when the message was not accepted, so the draft is kept. */
export type ComposerSender<A = unknown> = (text: string, attachments: A[]) => void | boolean;

interface QueueingComposerOptions<A> {
  queue: Pick<MessageQueueApi<A>, 'sendNow' | 'remove'> & Partial<Pick<MessageQueueApi<A>, 'addToTurn' | 'steerAvailable' | 'submitAddsToTurn' | 'queueMessage'>>;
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
const STEERING_HINT_WITH_QUEUE = 'Add to this turn (Enter) · Add to queue (⌥/Alt+Enter) · Send now (⌘/Ctrl+Enter)';

/**
 * What ⌥/Alt+Enter does: the opposite of Enter. Where Enter joins the running turn it queues the
 * message, and where Enter queues it joins the turn. Null where the host cannot add to a turn.
 */
export function alternateEnterAction(queue: { steerAvailable?: boolean; submitAddsToTurn?: boolean; addToTurn?: unknown; queueMessage?: unknown }): 'queue' | 'add-to-turn' | null {
  if (!queue.steerAvailable) return null;
  if (queue.submitAddsToTurn) return queue.queueMessage ? 'queue' : null;
  return queue.addToTurn ? 'add-to-turn' : null;
}

/** The hint shown under a composer while the agent works. */
export function queueHintFor(queue: Parameters<typeof alternateEnterAction>[0]): string {
  const alternate = alternateEnterAction(queue);
  if (alternate === 'queue') return STEERING_HINT_WITH_QUEUE;
  return alternate === 'add-to-turn' ? QUEUE_HINT_WITH_STEERING : QUEUE_HINT;
}

/**
 * Queue behaviour shared by every composer: ⌘/Ctrl+Enter sends ahead of the queue, and a
 * waiting message can be pulled back into the draft for editing.
 */
export function useQueueingComposer<A = unknown>({ queue, setText, submit, baseKeyDown, focus }: QueueingComposerOptions<A>) {
  const { sendNow, remove, addToTurn, queueMessage } = queue;
  const alternate = alternateEnterAction(queue);
  const alternateSender = alternate === 'queue' ? queueMessage : alternate === 'add-to-turn' ? addToTurn : undefined;

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.defaultPrevented) return;
    if (isSendNowKey(event) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit(sendNow);
      return;
    }
    // Where the host can add to a running turn, ⌥/Alt+Enter does what Enter does not; elsewhere the key keeps its normal meaning.
    if (alternateSender && isAddToTurnKey(event) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit(alternateSender);
      return;
    }
    baseKeyDown(event);
  }, [submit, sendNow, alternateSender, baseKeyDown]);

  /** Take a waiting message out of the queue and put its text ahead of whatever is being typed. */
  const editQueued = useCallback((message: QueuedMessage) => {
    remove(message.id);
    setText(draft => (draft.trim() ? `${message.text}\n${draft}` : message.text));
    focus();
  }, [remove, setText, focus]);

  return { onKeyDown, editQueued, waitingPlaceholder: WAITING_PLACEHOLDER, queueHint: queueHintFor(queue) };
}
