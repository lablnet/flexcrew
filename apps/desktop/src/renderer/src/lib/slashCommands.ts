/** Slash commands can switch or clear the chat, so the queue never makes them wait. */
export function isSlashCommand(text: string): boolean {
  return text.trimStart().startsWith('/');
}

/** The command that shows what is using the context window; the context ring runs it. */
export const CONTEXT_COMMAND = '/context';
