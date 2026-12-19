/**
 * Rules for the per-chat message queue: messages sent while the agent is working wait here
 * and go out one at a time. Every function is pure and returns a new state; the React side
 * (`useMessageQueue`) only decides *when* to dispatch.
 */

/** Waiting messages allowed per chat, so a stuck chat cannot grow without bound. */
export const MAX_QUEUED_PER_CHAT = 20;

/**
 * A message waiting to be sent. `TAttachment` is whatever the host attaches (staged files on
 * desktop, upload ids on web) and `TContext` anything else it needs at send time (desktop: the
 * agent tab). The queue never looks inside either.
 */
export interface QueuedMessage<TAttachment = unknown, TContext = unknown> {
  id: string;
  /** Chat the message was written in. It is only ever sent to that chat. */
  chatId: string;
  text: string;
  attachments: readonly TAttachment[];
  /** Captured when the message was written, so a later send behaves as it would have then. */
  context?: TContext;
  /** Sent ahead of everything else, even while the chat's queue is paused. */
  urgent?: boolean;
  /**
   * Handed to the turn that is running ("Add to this turn"): the agent takes it at its next step.
   * It stays in the queue until the host says it was taken; if the turn ends first, it is an
   * ordinary waiting message again and goes out the normal way.
   */
  steering?: boolean;
}

export interface MessageQueueState<M extends QueuedMessage = QueuedMessage> {
  /** All chats' messages in dispatch order. */
  readonly items: readonly M[];
  /** Chats whose queue is held until the user resumes it. */
  readonly paused: readonly string[];
}

export const EMPTY_QUEUE: MessageQueueState<never> = { items: [], paused: [] };

/**
 * What happened to a message handed to the agent. `started` resolves when its turn is over.
 * `busy`: the agent was held by another turn, so the message should wait and go again.
 * `not-started`: the agent could not take it for a reason the user has to fix first.
 */
export type SendOutcome = 'started' | 'busy' | 'not-started';

export type QueueRejection = 'empty' | 'full' | 'command';

export const QUEUE_REJECTION_TEXT: Record<QueueRejection, string> = {
  empty: 'Write a message first.',
  full: `You can queue up to ${MAX_QUEUED_PER_CHAT} messages per chat. Remove one or wait for FlexCrew to catch up.`,
  command: 'Commands can’t wait in the queue. Use “Send now”, or wait for the current reply.',
};

export function queuedFor<M extends QueuedMessage>(state: MessageQueueState<M>, chatId: string): M[] {
  return state.items.filter(item => item.chatId === chatId);
}

export function isPaused(state: MessageQueueState, chatId: string): boolean {
  return state.paused.includes(chatId);
}

interface Submission {
  chatId: string;
  text: string;
  attachmentCount: number;
  /** The message would have to wait: a turn is running or other messages are ahead of it. */
  mustWait: boolean;
  /**
   * The host treats this text as a command. Commands can switch or clear the chat, which
   * would strand whatever is queued behind them, so they are never made to wait.
   */
  isCommand?: boolean;
}

/** Why a message cannot be accepted, or null when it can. */
export function rejectionFor(state: MessageQueueState, submission: Submission): QueueRejection | null {
  if (!submission.text.trim() && submission.attachmentCount === 0) return 'empty';
  if (queuedFor(state, submission.chatId).length >= MAX_QUEUED_PER_CHAT) return 'full';
  if (submission.mustWait && submission.isCommand) return 'command';
  return null;
}

/** Add a message at the back of its chat's queue, or at the front when it is urgent. */
export function enqueue<M extends QueuedMessage>(state: MessageQueueState<M>, message: M): MessageQueueState<M> {
  const others = state.items.filter(item => item.id !== message.id);
  if (!message.urgent) return { ...state, items: [...others, message] };
  return { ...state, items: placeFirstInChat(others, message) };
}

/** Put a message that could not be sent back where it was taken from: the front of its chat. */
export function restore<M extends QueuedMessage>(state: MessageQueueState<M>, message: M): MessageQueueState<M> {
  const others = state.items.filter(item => item.id !== message.id);
  return { ...state, items: placeFirstInChat(others, message) };
}

export function remove<M extends QueuedMessage>(state: MessageQueueState<M>, id: string): MessageQueueState<M> {
  return { ...state, items: state.items.filter(item => item.id !== id) };
}

/** Move a message to the front of its chat and let it skip a paused queue ("Send now"). */
export function promote<M extends QueuedMessage>(state: MessageQueueState<M>, id: string): MessageQueueState<M> {
  const message = state.items.find(item => item.id === id);
  if (!message) return state;
  return restore(state, { ...message, urgent: true });
}

/**
 * Whether a waiting message can be added to the running turn: text, files or both (files are
 * already staged for the chat; the host checks them again), and never a command, which is an
 * action and not something to say.
 */
export function canSteer(message: Pick<QueuedMessage, 'text' | 'attachments' | 'steering'>, isCommand: boolean): boolean {
  return !message.steering && !isCommand && (message.text.trim().length > 0 || message.attachments.length > 0);
}

/** Mark a message as handed to the running turn, or take the mark off again. */
export function setSteering<M extends QueuedMessage>(state: MessageQueueState<M>, id: string, steering: boolean): MessageQueueState<M> {
  if (!state.items.some(item => item.id === id && !!item.steering !== steering)) return state;
  return { ...state, items: state.items.map(item => (item.id === id ? { ...item, steering: steering || undefined } : item)) };
}

/** The turn is over: whatever it did not take is an ordinary waiting message again. */
export function clearSteering<M extends QueuedMessage>(state: MessageQueueState<M>, chatId: string): MessageQueueState<M> {
  if (!state.items.some(item => item.chatId === chatId && item.steering)) return state;
  return { ...state, items: state.items.map(item => (item.chatId === chatId && item.steering ? { ...item, steering: undefined } : item)) };
}

/** Swap a message with the one before it in the same chat. */
export function moveUp<M extends QueuedMessage>(state: MessageQueueState<M>, id: string): MessageQueueState<M> {
  const index = state.items.findIndex(item => item.id === id);
  if (index < 0) return state;
  const chatId = state.items[index].chatId;
  let previous = index - 1;
  while (previous >= 0 && state.items[previous].chatId !== chatId) previous--;
  if (previous < 0) return state;
  const items = [...state.items];
  [items[previous], items[index]] = [items[index], items[previous]];
  return { ...state, items };
}

export function pause<M extends QueuedMessage>(state: MessageQueueState<M>, chatId: string): MessageQueueState<M> {
  if (isPaused(state, chatId)) return state;
  return { ...state, paused: [...state.paused, chatId] };
}

export function resume<M extends QueuedMessage>(state: MessageQueueState<M>, chatId: string): MessageQueueState<M> {
  if (!isPaused(state, chatId)) return state;
  return { ...state, paused: state.paused.filter(name => name !== chatId) };
}

/**
 * Move a chat's waiting messages (and its pause) to another id: a new chat only gets its real
 * id when its first message is sent, and what was queued behind that message must follow it.
 */
export function rekeyChat<M extends QueuedMessage>(state: MessageQueueState<M>, from: string, to: string): MessageQueueState<M> {
  if (from === to) return state;
  return {
    items: state.items.map(item => (item.chatId === from ? { ...item, chatId: to } : item)),
    paused: [...new Set(state.paused.map(name => (name === from ? to : name)))],
  };
}

/** Drop every waiting message of one chat; an emptied queue is no longer paused. */
export function clearChat<M extends QueuedMessage>(state: MessageQueueState<M>, chatId: string): MessageQueueState<M> {
  return {
    items: state.items.filter(item => item.chatId !== chatId),
    paused: state.paused.filter(name => name !== chatId),
  };
}

/**
 * The message to send next for a chat, or null. A paused queue only releases urgent
 * messages, so "Send now" and a direct send still work while the rest is held.
 */
export function nextFor<M extends QueuedMessage>(state: MessageQueueState<M>, chatId: string): M | null {
  const head = state.items.find(item => item.chatId === chatId);
  if (!head) return null;
  if (isPaused(state, chatId) && !head.urgent) return null;
  return head;
}

/** ⌘Enter / Ctrl+Enter in a composer: send ahead of the queue. */
export function isSendNowKey(event: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): boolean {
  return event.key === 'Enter' && !event.shiftKey && (event.metaKey || event.ctrlKey);
}

/** ⌥Enter / Alt+Enter in a composer: add the draft to the turn that is running, without stopping it. */
export function isAddToTurnKey(event: { key: string; altKey: boolean; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): boolean {
  return event.key === 'Enter' && event.altKey && !event.shiftKey && !event.metaKey && !event.ctrlKey;
}

function placeFirstInChat<M extends QueuedMessage>(items: readonly M[], message: M): M[] {
  const first = items.findIndex(item => item.chatId === message.chatId);
  if (first < 0) return [...items, message];
  return [...items.slice(0, first), message, ...items.slice(first)];
}
