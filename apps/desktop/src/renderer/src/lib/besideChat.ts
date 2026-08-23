import type { ChatMessage, DesktopAgentState } from '../../../shared/types/index.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import type { PendingQA } from '../../../shared/types/qa.js';
import { mergeLiveMessages } from './liveMessages.js';

/** What the pane of a chat shown beside the open one knows: its state and what is live in its turn. */
export interface BesideChatState {
  state: DesktopAgentState | null;
  live: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  approval: PendingApproval | null;
  qa: PendingQA | null;
  error: string | null;
}

export const BESIDE_IDLE: BesideChatState = { state: null, live: [], streamText: '', processing: false, status: '', approval: null, qa: null, error: null };

/** Same events the open chat handles (`useDesktopAgent`), applied to this one chat only. Unknown events change nothing. */
export function reduceBeside(current: BesideChatState, channel: string, payload: unknown): BesideChatState {
  const data = (payload ?? {}) as Record<string, unknown>;
  switch (channel) {
    case 'agent:state': {
      const next = payload as DesktopAgentState;
      return { ...current, state: next, processing: !!next.processing, live: next.processing ? current.live : [] };
    }
    case 'agent:turn-start': return { ...current, live: [], streamText: '', error: null };
    case 'agent:append-message': return { ...current, live: [...current.live, payload as ChatMessage] };
    case 'agent:turn-end': return { ...current, live: [], streamText: '', approval: null, qa: null };
    case 'agent:processing': {
      const processing = !!data.processing;
      return { ...current, processing, status: typeof data.status === 'string' ? data.status : current.status, streamText: processing ? current.streamText : '' };
    }
    case 'agent:stream-start':
    case 'agent:stream-end': return { ...current, streamText: '' };
    case 'agent:stream-token': return { ...current, streamText: typeof data.full === 'string' ? data.full : current.streamText };
    case 'agent:approval-needed': return { ...current, approval: payload as PendingApproval };
    case 'agent:qa-needed': return { ...current, qa: payload as PendingQA };
    case 'agent:error': return { ...current, error: typeof data.message === 'string' ? data.message : 'Something went wrong.' };
    default: return current;
  }
}

/** The transcript to draw: saved messages with what the running turn has added. */
export function besideMessages(current: BesideChatState): ChatMessage[] {
  return mergeLiveMessages(current.state?.messages ?? [], current.live);
}

/** Whether the composer may send: the chat is known, idle, and not waiting for an answer. */
export function canSendBeside(current: BesideChatState, text: string): boolean {
  return !!current.state && !current.processing && !current.approval && !current.qa && text.trim().length > 0;
}

/** Messages a chat shown beside the open one may hold while it works (the main queue's cap is the same). */
export const MAX_BESIDE_QUEUE = 20;

/** A message waiting for the chat, with the files already staged for it. */
export interface BesideQueued<A = unknown> {
  text: string;
  attachments: readonly A[];
}

/** Add a message at the end of the waiting list; null when there is nothing to send or the list is full. */
export function enqueueBeside<A>(queue: readonly BesideQueued<A>[], text: string, attachments: readonly A[] = []): BesideQueued<A>[] | null {
  if ((!text.trim() && attachments.length === 0) || queue.length >= MAX_BESIDE_QUEUE) return null;
  return [...queue, { text, attachments }];
}

/** A slash command is run now or not at all; it would not mean the same after the reply it waits for. */
export function isBesideCommand(text: string): boolean {
  return text.trimStart().startsWith('/');
}

/** Whether the next waiting message may go out: something waits, the chat is idle and nothing needs the user. */
export function nextBesideMessage<A>(queue: readonly BesideQueued<A>[], current: BesideChatState, held: boolean): BesideQueued<A> | null {
  if (held || queue.length === 0 || !current.state || current.processing || current.approval || current.qa) return null;
  return queue[0] ?? null;
}
