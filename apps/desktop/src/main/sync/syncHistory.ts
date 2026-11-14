import type { SessionStorageProvider } from '@flexcrew/core/services/storage/types.js';
import { deserializeMessages, serializeMessages } from '@flexcrew/core/services/session/messageSerializer.js';
import type { SyncHistory } from '@flexcrew/core/services/sync/syncEngine.js';
import type { SerializedMessage } from '@flexcrew/core/types/session.js';

/** The part of the session store sync needs (satisfied by the storage provider's `sessions`). */
export type SyncSessions = Pick<SessionStorageProvider, 'load' | 'save' | 'importSession'>;

/**
 * The local conversations as sync sees them. A chat that is open, parked or working lives in memory in its agent and
 * would overwrite a write made here, so for those `append` says `busy` and the engine tries again on a later round.
 */
export function createSyncHistory(deps: {
  sessions: SyncSessions;
  isLoaded(name: string): boolean;
  /** Add messages to a chat a host holds in memory (shown at once, saved by the host). */
  appendLoaded(name: string, messages: ReturnType<typeof deserializeMessages>): 'ok' | 'busy' | 'missing';
}): SyncHistory {
  return {
    async read(name) {
      const messages = await deps.sessions.load(name);
      return messages ? serializeMessages(messages) : null;
    },
    async append(name, added: SerializedMessage[]) {
      if (deps.isLoaded(name)) return deps.appendLoaded(name, deserializeMessages(added));
      const messages = await deps.sessions.load(name);
      if (!messages) return 'missing';
      await deps.sessions.save(name, [...messages, ...deserializeMessages(added)]);
      // The chat may have been opened while this was being written; its agent then holds the older copy and will save over
      // ours. Say so, and the next round (its download position did not move) puts the messages in the open chat instead.
      return deps.isLoaded(name) ? 'busy' : 'ok';
    },
    async createFromCloud(name, title, added, createdAt) {
      if (!deps.sessions.importSession) return false;
      return !!(await deps.sessions.importSession(name, deserializeMessages(added), { title, createdAt, updatedAt: createdAt }));
    },
  };
}
