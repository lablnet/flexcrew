import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ChatSyncState, SyncStateStore } from './syncEngine.js';

interface FileShape { chats: Record<string, ChatSyncState>; cursor: string | null; /** Whose cloud account the ids below belong to. */ owner?: string }

/** `sync.json`: per-chat sync facts only (no message text, no tokens), written atomically with mode 0600. */
export function fileSyncState(file: string): SyncStateStore & { forget(key: string): void; all(): Record<string, ChatSyncState>; claim(owner: string | null): boolean } {
  let data: FileShape | undefined;
  const load = (): FileShape => {
    if (data) return data;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<FileShape>;
      data = { chats: parsed.chats && typeof parsed.chats === 'object' ? parsed.chats : {}, cursor: typeof parsed.cursor === 'string' ? parsed.cursor : null, owner: typeof parsed.owner === 'string' ? parsed.owner : undefined };
    } catch {
      // A missing file is a first run. An unreadable one is kept aside, never overwritten: it holds the user's per-chat choices.
      if (existsSync(file)) { try { renameSync(file, `${file}.unreadable-${Date.now()}`); } catch { /* keep going with an empty state */ } }
      data = { chats: {}, cursor: null };
    }
    return data;
  };
  const save = (): void => {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(load()), { mode: 0o600 });
    renameSync(temp, file);
  };
  return {
    get: (key) => load().chats[key],
    set: (key, state) => { load().chats[key] = state; save(); },
    find: (remoteId) => Object.entries(load().chats).find(([, s]) => s.remoteId === remoteId)?.[0],
    cursor: () => load().cursor,
    setCursor: (value) => { load().cursor = value; save(); },
    forget: (key) => { delete load().chats[key]; save(); },
    /**
     * Whose cloud account this state belongs to. When another account signs in, the cloud ids and the download position
     * of the first one mean nothing to it, so they are dropped. The chats already here are the first account's, so they
     * stay on this device until the user opts them in: they must not land in the other account's cloud unasked.
     * Returns true when another account's state was reset (the caller marks chats it has not seen yet the same way).
     */
    claim: (owner) => {
      const d = load();
      if (!owner || d.owner === owner) return false;
      const switched = !!d.owner;
      if (switched) {
        for (const key of Object.keys(d.chats)) d.chats[key] = { choice: 'device' };
        d.cursor = null;
      }
      d.owner = owner;
      save();
      return switched;
    },
    all: () => ({ ...load().chats }),
  };
}
