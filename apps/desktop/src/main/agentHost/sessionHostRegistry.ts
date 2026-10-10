/**
 * Which chats have a live agent host. One host is the open chat (`active`); a chat that is still
 * working when the user opens or starts another one is parked and keeps running. Pure bookkeeping:
 * it knows nothing about Electron or agents, only the small `SessionHostLike` surface, so the
 * rules are tested with fakes.
 *
 * Rules:
 * - an idle chat is never parked: its host is reused in place (or disposed) as before. A chat with
 *   work running in the background (`backgroundWork`) is not idle, with or without a turn;
 * - a parked host is disposed when its turn ends, and the chat is reported as finished until opened;
 * - a chat has at most one host: opening a parked chat brings that host back;
 * - no more than `maxRunning` chats work at once;
 * - one more chat can be shown beside the open one (`beside`). It keeps its own host while shown,
 *   idle or working. Closing it parks it when it is working and disposes it otherwise; opening it
 *   as the main chat promotes its host (the chat it replaces is parked or released as usual).
 * - a chat can also be shown in its own window (`detached`): same host rules as beside, one host
 *   per window, and the chat is then unavailable to the main window until that window is closed.
 */

export interface SessionHostLike {
  sessionName(): string | undefined;
  /** A turn is running (including one waiting for an approval or at a spending limit). */
  processing(): boolean;
  /** Work the chat left running without a turn (background specialists); its host must be kept for it. */
  backgroundWork?(): boolean;
  /** Whether this host may keep working while another chat is shown. */
  canPark(): boolean;
  /** Stop the running turn (used when a working chat cannot be kept in the background). */
  stop?(): void;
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
  private besideHost: H | undefined;
  /** The chat asked for beside the open one; set before its host has loaded it (and so has a name). */
  private besideTarget: string | undefined;
  private readonly detachedHosts = new Map<string, H>();

  constructor(private readonly deps: SessionHostRegistryDeps<H>) {
    this.current = deps.create();
  }

  /** A turn is running, or the chat has work in the background: either way the host is in use. */
  isBusy(host: H): boolean {
    return host.processing() || host.backgroundWork?.() === true;
  }

  /** The host of the chat that is open. */
  get active(): H {
    return this.current;
  }

  /** The host of the chat shown beside the open one, if any. */
  get beside(): H | undefined {
    return this.besideHost;
  }

  isBeside(host: H): boolean {
    return host === this.besideHost;
  }

  /** Name of the chat shown beside the open one (known as soon as it was asked for). */
  besideName(): string | undefined {
    return this.besideHost ? this.besideTarget : undefined;
  }

  isDetached(host: H): boolean {
    return [...this.detachedHosts.values()].includes(host);
  }

  isDetachedName(sessionName: string): boolean {
    return this.detachedHosts.has(sessionName);
  }

  /** The host of a chat shown in its own window. */
  detached(sessionName: string): H | undefined {
    return this.detachedHosts.get(sessionName);
  }

  /** Hosts showing a chat beside the open one or in a window of its own. */
  secondary(): H[] {
    return [...(this.besideHost ? [this.besideHost] : []), ...this.detachedHosts.values()];
  }

  /** Every host this registry holds (the open one, background ones and secondary ones). */
  all(): H[] {
    return [this.current, ...this.secondary(), ...this.parkedHosts.values()];
  }

  /**
   * A chat that lost its view (the pane closed, the window closed): a working chat that can continue in the
   * background does; one that cannot (it holds something only one chat can) is stopped and released, never left
   * running unseen; an idle one is released.
   */
  private keepOrRelease(host: H, name: string | undefined): void {
    if (this.isBusy(host) && name && host.canPark()) { this.setParked(name, host); return; }
    if (this.isBusy(host)) host.stop?.();
    void host.dispose().catch(() => {});
  }

  /** Keep a working host in the background. A different host already kept for that chat is released first, never silently replaced. */
  private setParked(name: string, host: H): void {
    const previous = this.parkedHosts.get(name);
    if (previous && previous !== host && !this.isBusy(previous)) void previous.dispose().catch(() => {});
    this.parkedHosts.set(name, host);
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
    if (this.current.sessionName() === sessionName) return this.current;
    if (this.besideHost && this.besideTarget === sessionName) return this.besideHost;
    return this.detachedHosts.get(sessionName) ?? this.parkedHosts.get(sessionName);
  }

  /** Chats with a turn in progress, the open one included. */
  running(): string[] {
    return [this.current, ...(this.besideHost ? [this.besideHost] : []), ...this.detachedHosts.values(), ...this.parkedHosts.values()]
      .filter(host => this.isBusy(host))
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
    if (sessionName && this.detachedHosts.has(sessionName)) throw new Error('This chat is open in its own window.');
    if (sessionName && this.current.sessionName() === sessionName) return { host: this.current, reused: true };

    // The chat shown beside the open one becomes the open chat: it keeps its host, and the chat it
    // replaces is parked (when working) or released, like any other switch.
    if (sessionName && this.besideHost && this.besideTarget === sessionName) {
      const promoted = this.besideHost;
      const replaced = this.current;
      if (this.isBusy(replaced)) {
        if (!replaced.canPark()) throw new Error('This chat is still working and cannot continue in the background. Wait for it to finish or stop it first.');
        this.park(replaced);
      } else {
        void replaced.dispose().catch(() => {});
      }
      this.besideHost = undefined;
      this.besideTarget = undefined;
      this.current = promoted;
      this.acknowledge(sessionName);
      this.changed();
      return { host: promoted, reused: true };
    }

    const parked = sessionName ? this.parkedHosts.get(sessionName) : undefined;
    const previous = this.current;
    if (this.isBusy(previous)) {
      if (!previous.canPark()) throw new Error('This chat is still working and cannot continue in the background. Wait for it to finish or stop it first.');
      this.park(previous);
    }

    if (parked) {
      this.parkedHosts.delete(sessionName!);
      this.current = parked;
      // The chat we came from was idle and is not needed any more.
      if (!this.isBusy(previous)) void previous.dispose().catch(() => {});
      this.acknowledge(sessionName!);
      this.changed();
      return { host: parked, reused: true };
    }

    // An idle host is reused in place; a parked one needs a fresh host for the new chat.
    if (this.isBusy(previous)) this.current = this.deps.create();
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
    if (host === this.current || host === this.besideHost || this.isDetached(host) || this.isBusy(host)) {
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

  /**
   * A chat's turn ended before the user moved away from it (a quick background task), so it was
   * never parked. Report it as finished like any other background chat, until it is opened.
   */
  markFinished(sessionName: string): void {
    if (this.current.sessionName() === sessionName || this.finishedChats.has(sessionName)) return;
    this.finishedChats.add(sessionName);
    this.changed();
  }

  /** The user has seen this chat's result. */
  acknowledge(sessionName: string): void {
    if (this.finishedChats.delete(sessionName)) this.changed();
  }

  /** The chat was deleted: forget any record of it. Its host must be stopped first. */
  forget(sessionName: string): void {
    if (this.besideHost && this.besideTarget === sessionName) {
      void this.besideHost.dispose().catch(() => {});
      this.besideHost = undefined;
      this.besideTarget = undefined;
    }
    const windowed = this.detachedHosts.get(sessionName);
    if (windowed) {
      this.detachedHosts.delete(sessionName);
      void windowed.dispose().catch(() => {});
    }
    const host = this.parkedHosts.get(sessionName);
    if (host) {
      this.parkedHosts.delete(sessionName);
      void host.dispose().catch(() => {});
    }
    this.finishedChats.delete(sessionName);
    this.changed();
  }

  /**
   * Show `sessionName` beside the open chat. `reused` is true when its host already exists (shown
   * beside, or working in the background), so the caller must not load the chat again. A chat that
   * is not the open one and has no other host gets a fresh host (`reused` false).
   */
  openBeside(sessionName: string): { host: H; reused: boolean } {
    if (this.current.sessionName() === sessionName) throw new Error('This chat is already open.');
    if (this.detachedHosts.has(sessionName)) throw new Error('This chat is open in its own window.');
    if (this.besideHost && this.besideTarget === sessionName) return { host: this.besideHost, reused: true };
    const parked = this.parkedHosts.get(sessionName);
    this.closeBesideQuietly();
    if (parked) {
      this.parkedHosts.delete(sessionName);
      this.besideHost = parked;
      this.besideTarget = sessionName;
      this.acknowledge(sessionName);
      this.changed();
      return { host: parked, reused: true };
    }
    this.finishedChats.delete(sessionName);
    this.besideHost = this.deps.create();
    this.besideTarget = sessionName;
    this.changed();
    return { host: this.besideHost, reused: false };
  }

  /** Stop showing the chat beside the open one: a working chat keeps going in the background. */
  closeBeside(): void {
    if (!this.besideHost) return;
    this.closeBesideQuietly();
    this.changed();
  }

  private closeBesideQuietly(): void {
    const host = this.besideHost;
    if (!host) return;
    const name = this.besideTarget;
    this.besideHost = undefined;
    this.besideTarget = undefined;
    this.keepOrRelease(host, name);
  }

  /**
   * Show `sessionName` in its own window. A chat shown beside the open one, or working in the
   * background, moves there with its host (`reused`); otherwise it gets a fresh host. The chat
   * the main window has open cannot be shown in a window as well.
   */
  openDetached(sessionName: string): { host: H; reused: boolean } {
    if (this.current.sessionName() === sessionName) throw new Error('Open another chat in the main window first, then show this one in its own window.');
    const existing = this.detachedHosts.get(sessionName);
    if (existing) return { host: existing, reused: true };
    let host: H | undefined;
    if (this.besideHost && this.besideTarget === sessionName) {
      host = this.besideHost;
      this.besideHost = undefined;
      this.besideTarget = undefined;
    } else if (this.parkedHosts.has(sessionName)) {
      host = this.parkedHosts.get(sessionName);
      this.parkedHosts.delete(sessionName);
    }
    this.finishedChats.delete(sessionName);
    if (host) {
      this.detachedHosts.set(sessionName, host);
      this.changed();
      return { host, reused: true };
    }
    host = this.deps.create();
    this.detachedHosts.set(sessionName, host);
    this.changed();
    return { host, reused: false };
  }

  /** The window of this chat was closed: a working chat keeps going in the background, an idle one is released. */
  closeDetached(sessionName: string): void {
    const host = this.detachedHosts.get(sessionName);
    if (!host) return;
    this.detachedHosts.delete(sessionName);
    this.keepOrRelease(host, sessionName);
    this.changed();
  }

  private park(host: H): void {
    const name = host.sessionName();
    if (!name) throw new Error('A chat without a name cannot run in the background.');
    this.setParked(name, host);
  }

  private changed(): void {
    this.deps.onChange?.();
  }
}
