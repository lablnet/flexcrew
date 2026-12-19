/**
 * A finished Flex Pilot task handed to a chat: the draft the bar builds and the host checks.
 * Shared by the bar (which builds it) and the main process (which passes it to the app window).
 */

/** Longest draft handed to a chat. */
export const MAX_HANDOFF_CHARS = 4000;

/** The draft as the host accepts it: a non-empty string within the limit, or null. */
export function parseHandoffPrompt(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= MAX_HANDOFF_CHARS ? text : null;
}
