import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ChatSyncState, SyncStateStore } from './syncEngine.js';

interface FileShape { chats: Record<string, ChatSyncState>; cursor: string | null }

/** `sync.json`: per-chat sync facts only (no message text, no tokens), written atomically with mode 0600. */
export function fileSyncState(file: string): SyncStateStore & { forget(key: string): void; all(): Record<string, ChatSyncState> } {
  let data: FileShape | undefined;
  const load = (): FileShape => {
    if (data) return data;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<FileShape>;
      data = { chats: parsed.chats && typeof parsed.chats === 'object' ? parsed.chats : {}, cursor: typeof parsed.cursor === 'string' ? parsed.cursor : null };
    } catch { data = { chats: {}, cursor: null }; }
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
    all: () => ({ ...load().chats }),
  };
}
