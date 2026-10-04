/** Slash commands can switch or clear the chat, so the queue never makes them wait. */
export function isSlashCommand(text: string): boolean {
  return text.trimStart().startsWith('/');
}

/** The command that shortens the conversation to free up context; the context ring offers it. */
export const COMPACT_COMMAND = '/compact';

/**
 * Whether a prefill may replace what is in the message box. A prefill marked `keepDraft` is a
 * shortcut, not a request the user typed, so it never replaces a message being written.
 *
 * @param current The message box's text
 * @param keepDraft The prefill asked to leave a draft alone
 */
export function shouldPrefill(current: string, keepDraft?: boolean): boolean {
  return !keepDraft || current.trim().length === 0;
}
