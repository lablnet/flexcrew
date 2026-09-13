/**
 * Calls that act on "the open chat" can name the chat they were made for. The window may show another
 * chat by the time the call arrives (a switch is in flight, a second window, a stale button), and a
 * message, edit or limit change must never land in a chat the user did not write it in.
 * Callers that do not name a chat (older scripts) keep the previous "the open chat" meaning.
 */
export function requestedChat(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !value || value.length > 255) throw new Error('Invalid chat name.');
  return value;
}

/** True when the call named a chat and it is not the one open now. */
export function isStaleChat(requested: string | undefined, open: string | undefined): boolean {
  return requested !== undefined && requested !== open;
}

export const STALE_CHAT_MESSAGE = 'That chat is no longer open. Open it again and retry.';

/** Throws when the call named a chat and it is not the one open now (`openName`). */
export function assertOpenChat(value: unknown, openName: string | undefined): void {
  if (isStaleChat(requestedChat(value), openName)) throw new Error(STALE_CHAT_MESSAGE);
}
