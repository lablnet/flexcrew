/**
 * Passwords taken out of a chat message (`redactPasswordShare`), kept in this process's memory only,
 * per chat, for a short while, so they can be used for what the user meant (saved in the keyring
 * for a machine the agent adds from that message) without the model ever seeing them. Never written
 * anywhere, never sent to a window, gone after use, after `REMOVED_SECRET_TTL_MS` or when the app quits.
 */
export const REMOVED_SECRET_TTL_MS = 10 * 60_000;

export function createRemovedSecrets(now: () => number = Date.now) {
  const byChat = new Map<string, { password: string; at: number }>();
  return {
    /** Remember the last password taken out of a message of this chat. */
    keep(chat: string, passwords: readonly string[]): void {
      const password = passwords[passwords.length - 1];
      if (password) byChat.set(chat, { password, at: now() });
    },
    /** The chat's kept password, once: it is forgotten as it is handed out. */
    take(chat: string): string | null {
      const entry = byChat.get(chat);
      byChat.delete(chat);
      return entry && now() - entry.at <= REMOVED_SECRET_TTL_MS ? entry.password : null;
    },
    forget(chat: string): void {
      byChat.delete(chat);
    },
  };
}

export type RemovedSecrets = ReturnType<typeof createRemovedSecrets>;

/** The app's one store. */
export const removedSecrets = createRemovedSecrets();
