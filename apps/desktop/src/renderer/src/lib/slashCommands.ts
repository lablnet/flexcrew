/** Slash commands can switch or clear the chat, so the queue never makes them wait. */
export function isSlashCommand(text: string): boolean {
  return text.trimStart().startsWith('/');
}

/** The command that shortens the conversation to free up context; the context ring runs it. */
export const COMPACT_COMMAND = '/compact';
