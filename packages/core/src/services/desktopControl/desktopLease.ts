/**
 * One device-wide lease on the desktop's mouse and keyboard.
 *
 * Every source of desktop input (a chat's desktop tools, a Flex Pilot session,
 * a live call, a delegated task) acquires the lease before it acts. Only one
 * holder exists at a time; anyone else gets a clear `busy` answer naming the
 * holder's kind, never a silent wait. Ownership changes only by an explicit
 * release or hand-over.
 *
 * Each grant carries a generation and an AbortSignal. Stop, pause, takeover or
 * a hand-over moves the generation on and aborts the old signal, so work that
 * was queued under the old grant fails `isCurrent` before its next OS event
 * and can never run late. Resuming needs a new grant (and a fresh look at the
 * screen), never a replay.
 *
 * Observation (screenshots, window lists) follows the same rule: allowed when
 * the desktop is free or for the holder, refused for anyone else, so a second
 * chat cannot watch what another one is doing.
 *
 * Pure and host-agnostic: the clock is injected and nothing touches the OS.
 */

export type LeaseHolderKind = 'chat' | 'pilot' | 'call' | 'task' | 'recorder';

export interface LeaseOwner {
  /** Stable id assigned by the host (a chat's session name, a pilot id). Never from a model. */
  id: string;
  kind: LeaseHolderKind;
}

export interface LeaseGrant {
  readonly owner: LeaseOwner;
  readonly generation: number;
  /** Aborted as soon as this grant is no longer current. */
  readonly signal: AbortSignal;
}

export type LeaseAnswer = { ok: true; grant: LeaseGrant } | { ok: false; busy: LeaseBusy };
/** For observation: no grant is needed while the desktop is free. */
export type ObserveAnswer = { ok: true; grant: LeaseGrant | null } | { ok: false; busy: LeaseBusy };

export interface LeaseBusy {
  holderKind: LeaseHolderKind;
  since: number;
  message: string;
}

/** Why a grant stopped being current; reported to whoever held it. */
export type LeaseEndReason = 'released' | 'stopped' | 'paused' | 'takeover' | 'handed_over' | 'owner_gone';

export interface LeaseSnapshot {
  owner: LeaseOwner;
  generation: number;
  since: number;
}

const HOLDER_NAMES: Readonly<Record<LeaseHolderKind, string>> = {
  chat: 'another chat',
  pilot: 'Flex Pilot',
  call: 'a voice call',
  task: 'a delegated task',
  recorder: 'the skill recorder',
};

/** The user-facing busy text for `kind`, shared by every surface that reports it. */
export function desktopBusyMessage(kind: LeaseHolderKind): string {
  return `The desktop is in use by ${HOLDER_NAMES[kind]}. Try again when it finishes, or stop it first.`;
}

export class DesktopLeaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DesktopLeaseError';
  }
}

const VALID_KINDS: ReadonlySet<string> = new Set(Object.keys(HOLDER_NAMES));

function assertOwner(owner: LeaseOwner): void {
  if (!owner || typeof owner.id !== 'string' || !owner.id.trim() || owner.id.length > 256) {
    throw new DesktopLeaseError('A desktop lease owner needs a non-empty id.');
  }
  if (!VALID_KINDS.has(owner.kind)) throw new DesktopLeaseError(`Unknown desktop lease owner kind: ${String(owner.kind)}`);
}

interface Holder {
  owner: LeaseOwner;
  generation: number;
  since: number;
  controller: AbortController;
}

export class DesktopLease {
  private holder: Holder | null = null;
  private generation = 0;
  private readonly listeners = new Set<(snapshot: LeaseSnapshot | null, reason: LeaseEndReason | 'acquired') => void>();

  constructor(private readonly now: () => number = Date.now) {}

  /**
   * The current grant for `owner`: a new one when the desktop is free, the
   * holder's own grant when `owner` already holds it, else `busy`.
   * An owner id with a different kind is a different owner.
   */
  acquire(owner: LeaseOwner): LeaseAnswer {
    assertOwner(owner);
    const held = this.holder;
    if (held && !this.sameOwner(held.owner, owner)) return { ok: false, busy: this.busyOf(held) };
    if (held) return { ok: true, grant: this.grantOf(held) };
    const fresh = this.take(owner);
    this.notify('acquired');
    return { ok: true, grant: this.grantOf(fresh) };
  }

  /** True while `grant` is the live grant: same owner, same generation, not aborted. */
  isCurrent(grant: LeaseGrant): boolean {
    const held = this.holder;
    return Boolean(held && !grant.signal.aborted && held.generation === grant.generation && this.sameOwner(held.owner, grant.owner));
  }

  /** Throws a `DesktopLeaseError` unless `grant` is current. Call right before each OS event. */
  assertCurrent(grant: LeaseGrant): void {
    if (!this.isCurrent(grant)) {
      throw new DesktopLeaseError('Desktop control was stopped or paused. Take a fresh look at the screen before acting again.');
    }
  }

  /**
   * Keep the lease with its holder but end every grant issued so far (pause,
   * takeover). Queued work stops; the holder's next `acquire` gets a new
   * generation. Does nothing for anyone but the holder.
   */
  invalidate(ownerId: string, reason: Extract<LeaseEndReason, 'paused' | 'takeover'>): boolean {
    const held = this.holder;
    if (!held || held.owner.id !== ownerId) return false;
    held.controller.abort(reason);
    this.holder = { ...held, generation: ++this.generation, controller: new AbortController() };
    this.notify(reason);
    return true;
  }

  /** Give the lease up and end its grants. Does nothing for anyone but the holder. */
  release(ownerId: string, reason: Extract<LeaseEndReason, 'released' | 'stopped' | 'owner_gone'> = 'released'): boolean {
    const held = this.holder;
    if (!held || held.owner.id !== ownerId) return false;
    held.controller.abort(reason);
    this.holder = null;
    this.generation++;
    this.notify(reason);
    return true;
  }

  /**
   * Pass the lease from the holder of `grant` straight to `to` (a pilot
   * handing work to a delegated task), with no gap another owner could use.
   * Refused unless `grant` is current; the old grant ends.
   */
  handOver(grant: LeaseGrant, to: LeaseOwner): LeaseAnswer {
    assertOwner(to);
    if (!this.isCurrent(grant)) throw new DesktopLeaseError('Only the current holder can hand the desktop over.');
    this.holder?.controller.abort('handed_over');
    const fresh = this.take(to);
    this.notify('handed_over');
    return { ok: true, grant: this.grantOf(fresh) };
  }

  /**
   * Whether `owner` may look at the screen now: when the desktop is free or
   * `owner` holds it. Nobody watches another holder's work.
   */
  mayObserve(owner: LeaseOwner): ObserveAnswer {
    assertOwner(owner);
    const held = this.holder;
    if (!held) return { ok: true, grant: null };
    if (this.sameOwner(held.owner, owner)) return { ok: true, grant: this.grantOf(held) };
    return { ok: false, busy: this.busyOf(held) };
  }

  snapshot(): LeaseSnapshot | null {
    const held = this.holder;
    return held ? { owner: { ...held.owner }, generation: held.generation, since: held.since } : null;
  }

  /** Observe changes of holder or generation. Returns the unsubscribe function. */
  subscribe(listener: (snapshot: LeaseSnapshot | null, reason: LeaseEndReason | 'acquired') => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private take(owner: LeaseOwner): Holder {
    this.holder = { owner: { id: owner.id, kind: owner.kind }, generation: ++this.generation, since: this.now(), controller: new AbortController() };
    return this.holder;
  }

  private grantOf(held: Holder): LeaseGrant {
    return Object.freeze({ owner: { ...held.owner }, generation: held.generation, signal: held.controller.signal });
  }

  private busyOf(held: Holder): LeaseBusy {
    return { holderKind: held.owner.kind, since: held.since, message: desktopBusyMessage(held.owner.kind) };
  }

  private sameOwner(a: LeaseOwner, b: LeaseOwner): boolean {
    return a.id === b.id && a.kind === b.kind;
  }

  private notify(reason: LeaseEndReason | 'acquired'): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) {
      try {
        listener(snapshot, reason);
      } catch {
        // A listener's failure must not stop the lease from changing hands.
      }
    }
  }
}
