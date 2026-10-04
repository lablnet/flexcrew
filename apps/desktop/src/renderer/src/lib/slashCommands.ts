/** Slash commands can switch or clear the chat, so the queue never makes them wait. */
export function isSlashCommand(text: string): boolean {
  return text.trimStart().startsWith('/');
}
