/** The longest chat name the app accepts (they are storage keys). */
export const MAX_CHAT_NAME_CHARS = 255;

/** A chat name from outside (the renderer, a link): non-empty text of bounded length. Throws `Invalid <label>.` otherwise. */
export function parseChatName(value: unknown, label = 'chat name'): string {
  if (typeof value !== 'string' || !value || value.length > MAX_CHAT_NAME_CHARS) throw new Error(`Invalid ${label}.`);
  return value;
}

/** The same check as an assertion, for code that goes on using the value it checked. */
export function assertChatName(value: unknown, label = 'chat name'): asserts value is string {
  parseChatName(value, label);
}

/** Same rule, answering `null` instead of throwing (for reads that treat a bad name as "no such chat"). */
export function chatNameOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_CHAT_NAME_CHARS ? value : null;
}
