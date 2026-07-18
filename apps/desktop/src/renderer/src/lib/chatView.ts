import type { ChatViewListItem, ChatViewSnapshot } from '../../../shared/types/chatView.js';

/** How often a chat shown beside the open one is read again: quickly while it works, rarely when it is idle. */
export const CHAT_VIEW_POLL_MS = { working: 1500, idle: 8000 } as const;

export function chatViewPollMs(working: boolean): number {
  return working ? CHAT_VIEW_POLL_MS.working : CHAT_VIEW_POLL_MS.idle;
}

/** The chat to show: the remembered one while it is still offered, otherwise none (never a guess). */
export function chatToShow(chats: readonly ChatViewListItem[], remembered: string | null): string | null {
  return remembered && chats.some(chat => chat.name === remembered) ? remembered : null;
}

/** One line under the picker saying what the user is looking at. */
export function chatViewStatus(snapshot: ChatViewSnapshot | null, loading: boolean, error: string | null): string {
  if (error) return error;
  if (!snapshot) return loading ? 'Loading…' : 'Choose a chat to show here.';
  if (snapshot.working) return 'Working now. This view follows it.';
  return snapshot.messages.length === 0 ? 'No messages yet.' : 'Read only. Open the chat to reply.';
}
