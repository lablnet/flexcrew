/**
 * Which chats have a live agent host. One host is the open chat (`active`); a chat that is still
 * working when the user opens or starts another one is parked and keeps running. Pure bookkeeping:
 * it knows nothing about Electron or agents, only the small `SessionHostLike` surface, so the
 * rules are tested with fakes.
 *
 * Rules:
 * - an idle chat is never parked: its host is reused in place (or disposed) as before;
 * - a parked host is disposed when its turn ends, and the chat is reported as finished until opened;
 * - a chat has at most one host: opening a parked chat brings that host back;
 * - no more than `maxRunning` chats work at once.
 */

export interface SessionHostLike {
  sessionName(): string | undefined;
  /** A turn is running (including one waiting for an approval or at a spending limit). */
  processing(): boolean;
  /** Whether this host may keep working while another chat is shown. */
  canPark(): boolean;
  /** Release everything the host holds (connectors, timers). Called once, when it is idle. */
  dispose(): Promise<void>;
}

export interface SessionHostRegistryDeps<H> {
  create(): H;
  /** "Maximum running chats" from Settings. */
  maxRunning(): number;
  /** The set of working, waiting or finished chats changed. */
  onChange?(): void;
}

export class SessionHostRegistry<H extends SessionHostLike> {
  private current: H;
  private readonly parkedHosts = new Map<string, H>();
  private readonly finishedChats = new Set<string>();

  constructor(private readonly deps: SessionHostRegistryDeps<H>) {
    this.current = deps.create();
  }

  /** The host of the chat that is open. */
  get active(): H {
    return this.current;
  }

  /** Hosts working in the background, oldest first. */
  parked(): H[] {
    return [...this.parkedHosts.values()];
  }

  isActive(host: H): boolean {
    return host === this.current;
  }

  /** The live host of a chat, if it has one. */
  find(sessionName: string): H | undefined {
    return this.current.sessionName() === sessionName ? this.current : this.parkedHosts.get(sessionName);
  }

  /** Chats with a turn in progress, the open one included. */
  running(): string[] {
    return [this.current, ...this.parkedHosts.values()]
      .filter(host => host.processing())
      .flatMap(host => host.sessionName() ?? []);
  }

  /** Chats whose background turn ended and that have not been opened since. */
  finished(): string[] {
    return [...this.finishedChats];
  }

  /** Whether `host` may start a turn now without exceeding the cap on working chats. */
  canStart(host: H): boolean {
    const others = this.running().filter(name => name !== host.sessionName()).length;
    return others < Math.max(1, Math.floor(this.deps.maxRunning()));
  }

  /**
   * Make room to show `sessionName` (null: a brand-new chat) and return the host that will show
   * it. `reused` is true when that host already has the chat loaded, so the caller must not load
   * it again. Throws when the open chat is working and cannot run in the background.
   */
  open(sessionName: string | null): { host: H; reused: boolean } {
    if (sessionName && this.current.sessionName() === sessionName) return { host: this.current, reused: true };

    const parked = sessionName ? this.parkedHosts.get(sessionName) : undefined;
    const previous = this.current;
    if (previous.processing()) {
      if (!previous.canPark()) throw new Error('This chat is still working and cannot continue in the background. Wait for it to finish or stop it first.');
      this.park(previous);
    }

    if (parked) {
      this.parkedHosts.delete(sessionName!);
      this.current = parked;
      // The chat we came from was idle and is not needed any more.
      if (!previous.processing()) void previous.dispose().catch(() => {});
      this.acknowledge(sessionName!);
      this.changed();
      return { host: parked, reused: true };
    }

    // An idle host is reused in place; a parked one needs a fresh host for the new chat.
    if (previous.processing()) this.current = this.deps.create();
    if (sessionName) this.finishedChats.delete(sessionName);
    this.changed();
    return { host: this.current, reused: false };
  }

  /**
   * A host's turn ended. A parked host is done: it is removed and disposed, and its chat is
   * reported as finished until the user opens it.
   */
  settle(host: H): void {
    const name = host.sessionName();
    if (host === this.current || host.processing()) {
      this.changed();
      return;
    }
    if (name && this.parkedHosts.get(name) === host) {
      this.parkedHosts.delete(name);
      this.finishedChats.add(name);
      void host.dispose().catch(() => {});
    }
    this.changed();
  }

  /** The user has seen this chat's result. */
  acknowledge(sessionName: string): void {
    if (this.finishedChats.delete(sessionName)) this.changed();
  }

  /** The chat was deleted: forget any record of it. Its host must be stopped first. */
  forget(sessionName: string): void {
    const host = this.parkedHosts.get(sessionName);
    if (host) {
      this.parkedHosts.delete(sessionName);
      void host.dispose().catch(() => {});
    }
    this.finishedChats.delete(sessionName);
    this.changed();
  }

  private park(host: H): void {
    const name = host.sessionName();
    if (!name) throw new Error('A chat without a name cannot run in the background.');
    this.parkedHosts.set(name, host);
  }

  private changed(): void {
    this.deps.onChange?.();
  }
}
