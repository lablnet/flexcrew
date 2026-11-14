import type { SerializedMessage } from '../../types/session.js';
import { applyDownload, type RemoteMessage } from './applyDownload.js';
import { planUpload } from './planUpload.js';

/** What the engine remembers about one chat (docs/chat-sync.md). */
export interface ChatSyncState {
  /** The user's own choice for this chat; absent = the mode's default. */
  choice?: 'cloud' | 'device';
  remoteId?: string;
  /** The cloud name this chat uses when it is not the chat's own name (set by "start a new cloud copy"). */
  syncKey?: string;
  /** The server's last message from us (its `client_id`). */
  tailClientId?: string | null;
  /** The highest cloud `seq` already applied here. */
  downloadCursor?: number;
  status?: SyncStatus;
}

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'signed-out' | 'held-elsewhere' | 'needs-resync' | 'error';

export interface RemoteChat { id: string; title: string; syncKey: string | null; origin: string; metaRev: number; updatedAt: string; tailClientId: string | null }

export class LeaseHeldError extends Error {}
export class GapError extends Error { constructor(readonly tailClientId: string | null) { super('gap'); } }
export class SignedOutError extends Error {}
export class OfflineError extends Error {}

/** The cloud, as the engine needs it (the desktop adapter speaks HTTP to `/api/sync`). */
export interface SyncRemote {
  upsertChat(input: { syncKey: string; title: string }): Promise<RemoteChat>;
  listChanged(since: string | null): Promise<RemoteChat[]>;
  acquireLease(chatId: string, takeOver: boolean): Promise<void>;
  releaseLease(chatId: string): Promise<void>;
  /** Remove the cloud copy of a chat that was started on this computer. Resolves quietly if there is none. */
  deleteChat(chatId: string): Promise<void>;
  append(chatId: string, afterClientId: string | null, messages: readonly unknown[]): Promise<void>;
  messagesAfter(chatId: string, afterSeq: number): Promise<RemoteMessage[]>;
}

/** The local conversation store. `append` returns `busy` when the chat is open or working, so nothing is overwritten. */
export interface SyncHistory {
  read(key: string): SerializedMessage[] | null | Promise<SerializedMessage[] | null>;
  append(key: string, messages: SerializedMessage[]): 'ok' | 'busy' | 'missing' | Promise<'ok' | 'busy' | 'missing'>;
  /** A chat that only exists in the cloud: create it here. False when the name is taken. */
  createFromCloud(key: string, title: string, messages: SerializedMessage[], createdAt: string): boolean | Promise<boolean>;
}

export interface SyncStateStore {
  get(key: string): ChatSyncState | undefined;
  set(key: string, state: ChatSyncState): void;
  find(remoteId: string): string | undefined;
  /** Where the last cloud change list stopped. */
  cursor(): string | null;
  setCursor(value: string): void;
}

export interface SyncEngineDeps {
  remote: SyncRemote;
  history: SyncHistory;
  state: SyncStateStore;
  /** Local name for a chat that was started in the cloud. */
  cloudChatKey?: (remoteId: string) => string;
  onStatus?: (key: string, status: SyncStatus) => void;
}

const cloudKey = (id: string) => `chat-cloud-${id}`;
/** A chat name safe to use here: the cloud name of a "new copy" carries a `~`, which chat names do not allow. */
const localNameFor = (syncKey: string) => syncKey.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[^A-Za-z0-9]+/, 'c').slice(0, 200);

/** Maps a failure to what the user sees. Anything unexpected is `error`, never swallowed silently. */
function statusOf(error: unknown): SyncStatus {
  if (error instanceof SignedOutError) return 'signed-out';
  if (error instanceof OfflineError) return 'offline';
  if (error instanceof LeaseHeldError) return 'held-elsewhere';
  return 'error';
}

/**
 * Moves one chat's words between this computer and the cloud. It never throws: the result is a status, remembered
 * per chat. Which chats may sync at all is decided by `syncPolicy` before the engine is asked.
 */
export class SyncEngine {
  constructor(private readonly deps: SyncEngineDeps) {}

  private mark(key: string, status: SyncStatus): SyncStatus {
    const s = this.deps.state.get(key) ?? {};
    this.deps.state.set(key, { ...s, status });
    this.deps.onStatus?.(key, status);
    return status;
  }

  /** Upload what the cloud does not have yet (after a turn, or when the user turns sync on). */
  async push(key: string, title: string, options: { takeOver?: boolean } = {}): Promise<SyncStatus> {
    const { remote, history, state } = this.deps;
    this.mark(key, 'syncing');
    let leased: string | undefined;
    try {
      let s = state.get(key) ?? {};
      if (!s.remoteId) {
        const chat = await remote.upsertChat({ syncKey: s.syncKey ?? key, title });
        s = { ...s, remoteId: chat.id, tailClientId: chat.tailClientId, downloadCursor: s.downloadCursor ?? 0 };
        state.set(key, s);
      }
      const messages = await history.read(key);
      if (!messages) return this.mark(key, 'error');
      const remoteId = s.remoteId!;

      let scanFrom: string | null | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const plan = planUpload(key, messages, state.get(key)?.tailClientId ?? null, undefined, scanFrom);
        if (plan.status === 'resync') return this.mark(key, 'needs-resync');
        if (plan.batches.length === 0) return this.mark(key, 'synced');
        if (!leased) { await remote.acquireLease(remoteId, options.takeOver ?? false); leased = remoteId; }
        try {
          for (const batch of plan.batches) await remote.append(remoteId, batch.afterClientId, batch.messages);
          state.set(key, { ...(state.get(key) ?? {}), tailClientId: plan.tailClientId });
          return this.mark(key, 'synced');
        } catch (error) {
          // Another upload got in first: take the server's tail and plan again once.
          if (error instanceof GapError && attempt === 0) { scanFrom = state.get(key)?.tailClientId ?? null; state.set(key, { ...(state.get(key) ?? {}), tailClientId: error.tailClientId }); continue; }
          throw error;
        }
      }
      return this.mark(key, 'error');
    } catch (error) {
      return this.mark(key, statusOf(error));
    } finally {
      if (leased) await remote.releaseLease(leased).catch(() => undefined);
    }
  }

  /**
   * The way out of `needs-resync` (the local chat was rewound or edited, so the cloud copy no longer continues it).
   * The cloud is append-only, so this never rewrites it: `new-copy` leaves the old cloud chat as it is and uploads this
   * chat as a second one; `replace` deletes the old cloud copy first (only chats started on this computer can be
   * deleted) and uploads again. Words that came down from the cloud are not uploaded again, so a fresh copy holds only
   * what was written here. Nothing local changes.
   */
  async resync(key: string, title: string, mode: 'new-copy' | 'replace'): Promise<SyncStatus> {
    const { remote, state } = this.deps;
    const s = state.get(key) ?? {};
    if (mode === 'replace' && s.remoteId) {
      try { await remote.deleteChat(s.remoteId); } catch (error) { return this.mark(key, error instanceof SignedOutError || error instanceof OfflineError ? statusOf(error) : 'needs-resync'); }
    }
    const syncKey = mode === 'new-copy' ? `${key}~${Date.now().toString(36)}`.slice(0, 200) : s.syncKey;
    state.set(key, { choice: s.choice, syncKey, status: 'syncing', downloadCursor: 0 });
    return this.push(key, title);
  }

  /** Bring down what other devices added to a chat that exists here. Skipped (and retried later) while the chat is busy. */
  async pull(key: string): Promise<SyncStatus> {
    const { remote, history, state } = this.deps;
    const s = state.get(key);
    if (!s?.remoteId) return this.mark(key, 'synced');
    // A diverged chat must not take old cloud messages back in: they would undo the rewind.
    if (s.status === 'needs-resync') return 'needs-resync';
    try {
      const cursor = s.downloadCursor ?? 0;
      const incoming = await remote.messagesAfter(s.remoteId, cursor);
      if (incoming.length === 0) return this.mark(key, s.status === 'syncing' ? 'synced' : s.status ?? 'synced');
      const local = await history.read(key);
      if (!local) return this.mark(key, 'error');
      // Not diverged? If this copy was rewound or edited, the first thing a download would do is bring the old
      // messages back, so the chat waits for the user's choice instead.
      if (planUpload(key, local, s.tailClientId ?? null).status === 'resync') return this.mark(key, 'needs-resync');
      const result = applyDownload(key, local, incoming, cursor);
      if (result.append.length && (await history.append(key, result.append)) !== 'ok') return s.status ?? 'synced'; // busy: ask again next time
      state.set(key, { ...(state.get(key) ?? {}), downloadCursor: result.cursor });
      return this.mark(key, 'synced');
    } catch (error) {
      return this.mark(key, statusOf(error));
    }
  }

  /**
   * Chats started on the web or on another computer that this computer does not have yet. The caller's `wants` decides
   * which ones may be created here (the sync policy). Returns the local names that were created.
   */
  async discover(wants: (chat: RemoteChat) => boolean): Promise<string[]> {
    const { remote, history, state } = this.deps;
    const made: string[] = [];
    try {
      const since = state.cursor();
      const chats = await remote.listChanged(since);
      let newest = since;
      for (const chat of chats) {
        newest = !newest || chat.updatedAt > newest ? chat.updatedAt : newest;
        const known = state.find(chat.id) ?? (chat.syncKey && state.get(chat.syncKey)?.remoteId === chat.id ? chat.syncKey : undefined);
        if (known || !wants(chat)) continue;
        // A chat another computer saved keeps the name it has there (so both computers call it the same); a web chat gets a cloud name.
        const key = chat.syncKey ? localNameFor(chat.syncKey) : (this.deps.cloudChatKey ?? cloudKey)(chat.id);
        const messages = applyDownload(key, [], await remote.messagesAfter(chat.id, 0), 0);
        if (!messages.append.length) continue;
        if (!(await history.createFromCloud(key, chat.title, messages.append, chat.updatedAt))) continue;
        state.set(key, { choice: 'cloud', remoteId: chat.id, ...(chat.syncKey && chat.syncKey !== key ? { syncKey: chat.syncKey } : {}), downloadCursor: messages.cursor, tailClientId: chat.tailClientId, status: 'synced' });
        made.push(key);
      }
      if (newest && newest !== since) state.setCursor(newest);
    } catch { /* offline or signed out: the next round tries again */ }
    return made;
  }
}
