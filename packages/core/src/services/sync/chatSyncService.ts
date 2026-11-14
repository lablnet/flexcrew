import type { AgentMode } from '../../types/agent.js';
import { syncPolicy, type SyncPlace } from './syncPolicy.js';
import type { ChatSyncState, RemoteChat, SyncEngine, SyncRemote, SyncStateStore, SyncStatus } from './syncEngine.js';

export interface ChatSyncInfo {
  place: SyncPlace;
  /** `null` when the chat is not synced (device-only or unavailable). */
  status: SyncStatus | null;
  /** The switch may be shown for this chat. */
  canChoose: boolean;
}

export interface ChatSyncDeps {
  engine: SyncEngine;
  remote: Pick<SyncRemote, 'deleteChat'>;
  state: SyncStateStore & { forget(key: string): void };
  signedIn(): boolean;
  isPrivate(): boolean;
  isRemote(name: string): boolean;
  modeOf(name: string): AgentMode;
  /** The stored chats (name and title), for the periodic round. */
  chats(): Promise<Array<{ name: string; title: string; archived?: boolean }>>;
  titleOf(name: string): Promise<string>;
  /** Tell the windows a chat's sync info changed. */
  changed(name: string, info: ChatSyncInfo): void;
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
  debounceMs?: number;
  roundMs?: number;
}

/**
 * What to sync and when, for every chat. `syncPolicy` decides where a chat lives; the engine moves the words. Nothing
 * here throws: a failure is a status the user can read. Syncing never runs for a chat the policy leaves on the device.
 */
export class ChatSyncService {
  private timers = new Map<string, unknown>();
  /** The work in progress for each chat, so a chat is never synced by two things at once (timer, round, the user's buttons). */
  private chains = new Map<string, Promise<unknown>>();
  private round: unknown;
  private rounding = false;

  constructor(private readonly deps: ChatSyncDeps) {}

  private place(name: string): SyncPlace {
    const d = this.deps;
    return syncPolicy({ mode: d.modeOf(name), signedIn: d.signedIn(), choice: d.state.get(name)?.choice, isPrivate: d.isPrivate(), isRemote: d.isRemote(name) });
  }

  info(name: string): ChatSyncInfo {
    const place = this.place(name);
    return { place, canChoose: place !== 'unavailable', status: place === 'cloud' ? this.deps.state.get(name)?.status ?? null : null };
  }

  private announce(name: string): void { this.deps.changed(name, this.info(name)); }

  /** A turn ended: upload soon, once, however many turns end in a row. */
  turnEnded(name: string): void {
    if (this.place(name) !== 'cloud') return;
    const { schedule = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h as ReturnType<typeof setTimeout>) } = this.deps;
    const old = this.timers.get(name);
    if (old) cancel(old);
    this.timers.set(name, schedule(() => { this.timers.delete(name); void this.syncChat(name); }, this.deps.debounceMs ?? 2000));
  }

  /** Runs `work` for a chat after whatever is already running for it. Never rejects: a failure becomes the chat's `error` status. */
  private serial<T>(name: string, work: () => Promise<T>): Promise<T | null> {
    const previous = this.chains.get(name) ?? Promise.resolve();
    const next: Promise<T | null> = previous.then(work).catch(() => {
      const { state } = this.deps;
      state.set(name, { ...(state.get(name) ?? {}), status: 'error' });
      this.announce(name);
      return null;
    });
    this.chains.set(name, next);
    void next.then(() => { if (this.chains.get(name) === next) this.chains.delete(name); });
    return next;
  }

  syncChat(name: string, options: { takeOver?: boolean } = {}): Promise<SyncStatus | null> {
    return this.serial(name, async () => {
      if (this.place(name) !== 'cloud') return null;
      const { engine } = this.deps;
      const title = await this.deps.titleOf(name);
      await engine.pull(name);
      const status = await engine.push(name, title, options);
      this.announce(name);
      return status;
    });
  }

  /** The user's answer to "changed here and in the cloud" (see `SyncEngine.resync`). */
  async resync(name: string, mode: 'new-copy' | 'replace'): Promise<ChatSyncInfo> {
    if (this.place(name) !== 'cloud') return this.info(name);
    await this.serial(name, async () => { await this.deps.engine.resync(name, await this.deps.titleOf(name), mode); });
    this.announce(name);
    return this.info(name);
  }

  /** Tell the windows every chat's info again (the account changed, so what a chat may do did too). */
  async announceAll(): Promise<void> {
    for (const chat of await this.deps.chats().catch(() => [])) this.announce(chat.name);
  }

  /** The user's switch. Turning it off can also delete the cloud copy; the chat itself always stays here. */
  async setChoice(name: string, choice: 'cloud' | 'device', options: { deleteCloudCopy?: boolean } = {}): Promise<ChatSyncInfo> {
    const { state, remote } = this.deps;
    const before = state.get(name) ?? {};
    if (this.info(name).place === 'unavailable') return this.info(name);
    if (choice === 'device') {
      if (options.deleteCloudCopy && before.remoteId) await remote.deleteChat(before.remoteId).catch(() => undefined);
      const rest: ChatSyncState = { choice: 'device' };
      // Keeping the cloud copy keeps where we were, so turning sync back on continues instead of starting over.
      state.set(name, options.deleteCloudCopy ? rest : { ...before, choice: 'device', status: undefined });
      this.announce(name);
      return this.info(name);
    }
    state.set(name, { ...before, choice: 'cloud' });
    this.announce(name);
    void this.syncChat(name);
    return this.info(name);
  }

  /** Whether a chat found in the cloud may be created here: web chats are plain chats; another computer's chat follows the policy for its own kind. */
  private mayHold(chat: RemoteChat): boolean {
    const d = this.deps;
    if (chat.origin === 'web' || !chat.syncKey) return d.signedIn() && !d.isPrivate();
    const place = syncPolicy({ mode: d.modeOf(chat.syncKey), signedIn: d.signedIn(), choice: 'cloud', isPrivate: d.isPrivate(), isRemote: false });
    return place === 'cloud';
  }

  /** One round for every chat that lives in the cloud, plus chats other devices started. */
  async syncAll(): Promise<void> {
    if (this.rounding || !this.deps.signedIn()) return;
    this.rounding = true;
    try {
      const chats = await this.deps.chats();
      for (const chat of chats) if (!chat.archived) await this.syncChat(chat.name);
      // In private mode nothing is brought down, and the cursor must not move past chats that were left for later.
      if (!this.deps.isPrivate()) for (const name of await this.deps.engine.discover((c: RemoteChat) => this.mayHold(c))) this.announce(name);
    } catch { /* the stored chats could not be listed: the next round tries again */ } finally { this.rounding = false; }
  }

  start(): void {
    const { schedule = (fn, ms) => setInterval(fn, ms) } = this.deps;
    if (this.round) return;
    this.round = schedule(() => void this.syncAll(), this.deps.roundMs ?? 60_000);
    (this.round as { unref?: () => void })?.unref?.();
  }

  stop(): void {
    const { cancel = (h) => clearTimeout(h as ReturnType<typeof setTimeout>) } = this.deps;
    if (this.round) cancel(this.round);
    this.round = undefined;
    for (const t of this.timers.values()) cancel(t);
    this.timers.clear();
  }
}
