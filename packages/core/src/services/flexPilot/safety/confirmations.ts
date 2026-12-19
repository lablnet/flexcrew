/**
 * Confirmations bound to exactly what the user was shown.
 *
 * When the gate asks, the question is tied to one pilot, one lease
 * generation, one command (its position and canonical line) and, when known,
 * the element table and target app it was checked against. An answer counts
 * only for that question and only while all of it is still current: a late
 * "yes" after Stop, pause, a hand-over or a newer plan approves nothing. A
 * missing answer is a no once the question times out, and a new question for
 * the same pilot ends the old one as a no.
 *
 * A question about a risky action runs a short countdown (a few seconds, the
 * user's setting) and then ends as a no, so nothing consequential happens
 * while the user looks away. Holding a question (the pointer over it) stops
 * its countdown, up to the overall limit. A yes in the first moment after a
 * question appears does not count, so a click meant for something else, or
 * typing that was already under way, cannot approve it.
 *
 * The broker is host-agnostic: ids, time and timers are injected, and the
 * host shows questions through `notify` (summary and reason are untrusted
 * app and model text; show them as text). The host also decides where an
 * answer may come from; the broker only checks that it still fits.
 */

import { describeCommand } from '../grammar/elements.js';
import type { PilotCommand } from '../grammar/types.js';
import type { ConfirmPort } from './safetyGate.js';
import type { SafetyVerdict } from './verdict.js';

/** What a confirmation is about. Every field must still match when the answer arrives. */
export interface ConfirmationBinding {
  pilotId: string;
  /** Desktop lease generation the command was planned under. */
  generation: number;
  commandIndex: number;
  /** The canonical command line the user is asked about. */
  line: string;
  /** Identity of the element table the command was checked against. */
  table?: string;
  /** Bundle id or name of the app the command goes to. */
  app?: string | null;
}

export interface PendingConfirmation {
  id: string;
  binding: Readonly<ConfirmationBinding>;
  /** `press #15 (button "Delete selected")`: untrusted text. */
  summary: string;
  /** Why the gate asks: `target is button "Delete selected"`. */
  reason: string;
  askedAt: number;
  /** When it ends as a no, unless held. */
  expiresAt: number;
  /** The countdown's full length, for a question about a risky action; absent for the plain limit. */
  countdownMs?: number;
  /** True while the user holds it: the countdown stands still. */
  held?: boolean;
  /** What was left of the countdown when it was held. */
  remainingMs?: number;
}

/** Why a question ended without a yes, for the log and the panel. */
export type ConfirmationEnd = 'approved' | 'declined' | 'timed_out' | 'replaced' | 'cancelled' | 'stale';

/** Result of handing in an answer; `early` is a yes that came too soon and was ignored (the question stays open). */
export type AnswerResult = 'accepted' | 'early' | 'stale' | 'unknown';

/** What the host says is current when an answer arrives. */
export interface CurrentState {
  pilotId: string;
  generation: number;
  table?: string;
  app?: string | null;
}

export interface ConfirmationBrokerDeps {
  now: () => number;
  newId: () => string;
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (timer: unknown) => void;
  /** Show a new question, or report that one ended and how. */
  notify: (event: { pending: PendingConfirmation } | { ended: string; how: ConfirmationEnd }) => void;
  /** The overall limit of every question, held or not. */
  timeoutMs?: number;
  /** How soon after a question appears a yes counts. */
  settleMs?: number;
}

/** Options of one question. */
export interface AskOptions {
  /** Ends as a no after this long (within the overall limit): the countdown of a risky action. */
  countdownMs?: number;
}

interface Entry {
  pending: PendingConfirmation;
  resolve: (approved: boolean) => void;
  timer: unknown;
  /** The overall limit: the question ends here whatever happens to its countdown. */
  deadline: number;
}

export const CONFIRMATION_TIMEOUT_MS = 60_000;
/** A yes this soon after a question appears is ignored. */
export const CONFIRMATION_SETTLE_MS = 500;

export { CONFIRM_COUNTDOWN_SECONDS, countdownMs } from './countdown.js';

export class ConfirmationBroker {
  private readonly entries = new Map<string, Entry>();
  private readonly timeoutMs: number;
  private readonly settleMs: number;

  constructor(private readonly deps: ConfirmationBrokerDeps) {
    this.timeoutMs = deps.timeoutMs ?? CONFIRMATION_TIMEOUT_MS;
    this.settleMs = deps.settleMs ?? CONFIRMATION_SETTLE_MS;
    if (!(this.timeoutMs > 0)) throw new Error('confirmation timeout must be positive');
  }

  /** Ask about one command; resolves true only on an accepted yes. */
  ask(binding: ConfirmationBinding, summary: string, reason: string, options: AskOptions = {}): Promise<boolean> {
    // One question per pilot: a new one ends the old as a no.
    for (const entry of [...this.entries.values()]) {
      if (entry.pending.binding.pilotId === binding.pilotId) this.end(entry.pending.id, false, 'replaced');
    }
    const id = this.deps.newId();
    if (this.entries.has(id)) throw new Error('confirmation id reused');
    const askedAt = this.deps.now();
    const deadline = askedAt + this.timeoutMs;
    const countdown = options.countdownMs !== undefined && options.countdownMs > 0 ? Math.min(options.countdownMs, this.timeoutMs) : undefined;
    const pending: PendingConfirmation = {
      id,
      binding: Object.freeze({ ...binding }),
      summary,
      reason,
      askedAt,
      expiresAt: askedAt + (countdown ?? this.timeoutMs),
      ...(countdown !== undefined ? { countdownMs: countdown } : {}),
    };
    return new Promise<boolean>((resolve) => {
      const timer = this.timeOut(id, pending.expiresAt - askedAt);
      this.entries.set(id, { pending, resolve, timer, deadline });
      this.deps.notify({ pending });
    });
  }

  /**
   * Hold question `id` (the user is reading it) or let it go on. Held, its countdown stands still
   * until the overall limit; let go, it runs on for what was left. Only a countdown can be held.
   */
  hold(id: string, holding: boolean): void {
    const entry = this.entries.get(id);
    const pending = entry?.pending;
    if (!entry || !pending || pending.countdownMs === undefined || Boolean(pending.held) === holding) return;
    const now = this.deps.now();
    this.deps.clearTimer(entry.timer);
    if (holding) {
      const remainingMs = Math.max(0, pending.expiresAt - now);
      entry.pending = { ...pending, held: true, remainingMs, expiresAt: entry.deadline };
      entry.timer = this.timeOut(id, entry.deadline - now);
    } else {
      const expiresAt = Math.min(entry.deadline, now + (pending.remainingMs ?? 0));
      const { remainingMs: _left, ...rest } = pending;
      entry.pending = { ...rest, held: false, expiresAt };
      entry.timer = this.timeOut(id, expiresAt - now);
    }
    this.deps.notify({ pending: entry.pending });
  }

  /**
   * Hand in the user's answer to question `id`. It counts only when the
   * question is open and `current` still matches its binding; otherwise the
   * question ends as a no (`stale`), so it cannot be answered later either.
   */
  answer(id: string, approved: boolean, current: CurrentState): AnswerResult {
    const entry = this.entries.get(id);
    if (!entry) return 'unknown';
    if (!matches(entry.pending.binding, current)) {
      this.end(id, false, 'stale');
      return 'stale';
    }
    // A no always counts; a yes only once the question has been on screen a moment.
    if (approved === true && this.deps.now() - entry.pending.askedAt < this.settleMs) return 'early';
    this.end(id, approved === true, approved === true ? 'approved' : 'declined');
    return 'accepted';
  }

  /** End every open question of `pilotId` as a no (Stop, pause, takeover, new generation). */
  cancel(pilotId: string): void {
    for (const entry of [...this.entries.values()]) {
      if (entry.pending.binding.pilotId === pilotId) this.end(entry.pending.id, false, 'cancelled');
    }
  }

  /** End everything as a no (quit). */
  cancelAll(): void {
    for (const id of [...this.entries.keys()]) this.end(id, false, 'cancelled');
  }

  /** Open questions, optionally of one pilot. */
  open(pilotId?: string): PendingConfirmation[] {
    return [...this.entries.values()]
      .map((e) => e.pending)
      .filter((p) => pilotId === undefined || p.binding.pilotId === pilotId);
  }

  /**
   * A `ConfirmPort` for the gate that binds each question to the command and
   * to what `state()` says is current at the moment of asking.
   */
  portFor(state: () => CurrentState, countdown?: () => number): ConfirmPort {
    return (command: PilotCommand, v: SafetyVerdict) => {
      const now = state();
      return this.ask(bindingFor(command, now), describeCommand(command), v.reason, { countdownMs: countdown?.() });
    };
  }

  private timeOut(id: string, ms: number): unknown {
    return this.deps.setTimer(() => this.end(id, false, 'timed_out'), Math.max(0, ms));
  }

  private end(id: string, approved: boolean, how: ConfirmationEnd): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    this.deps.clearTimer(entry.timer);
    entry.resolve(approved);
    this.deps.notify({ ended: id, how });
  }
}

/** The binding for `command` under the current state. */
export function bindingFor(command: PilotCommand, state: CurrentState): ConfirmationBinding {
  return {
    pilotId: state.pilotId,
    generation: state.generation,
    commandIndex: command.index,
    line: command.raw,
    table: state.table,
    app: state.app,
  };
}

function matches(binding: ConfirmationBinding, current: CurrentState): boolean {
  if (binding.pilotId !== current.pilotId || binding.generation !== current.generation) return false;
  // A table or app known at the time of asking must not have changed since.
  if (binding.table !== undefined && binding.table !== current.table) return false;
  if (binding.app !== undefined && binding.app !== null && binding.app !== current.app) return false;
  return true;
}
