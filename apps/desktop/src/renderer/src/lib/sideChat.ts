/** The longest text "Use in main chat" puts in the main composer (the composer's own limit). */
export const MAX_MAIN_COMPOSER_TEXT = 20_000;

/**
 * What a side-chat reply becomes in the main chat's box: the reply, trimmed, or null when there is nothing to put
 * there. It is only ever placed in the box; the user decides whether to send it.
 */
export function textForMainComposer(reply: unknown): string | null {
  if (typeof reply !== 'string') return null;
  const text = reply.trim();
  if (!text) return null;
  return text.length > MAX_MAIN_COMPOSER_TEXT ? text.slice(0, MAX_MAIN_COMPOSER_TEXT) : text;
}

/**
 * The second button on a suggested-task card. In the main chat it runs the task "here"; in Side
 * Chat "here" is a temporary branch, so the same button hands the task to the main chat instead.
 * Either way it sends only through the main chat's own queue, as if the user had typed it there.
 */
export function suggestedTaskHereAction(inSideChat: boolean): { label: string; title: string; done: string } {
  return inSideChat
    ? { label: 'Send to main chat', title: 'Send this task to the main chat, which starts on it (it waits if that chat is busy)', done: 'Sent to the main chat' }
    : { label: 'Do it here', title: 'Send this task to the current chat', done: 'Sent to this chat' };
}
