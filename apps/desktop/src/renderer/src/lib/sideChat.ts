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
