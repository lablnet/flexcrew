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
  expiresAt: number;
}

/** Why a question ended without a yes, for the log and the panel. */
export type ConfirmationEnd = 'approved' | 'declined' | 'timed_out' | 'replaced' | 'cancelled' | 'stale';

/** Result of handing in an answer. */
export type AnswerResult = 'accepted' | 'stale' | 'unknown';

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
  timeoutMs?: number;
}

interface Entry {
  pending: PendingConfirmation;
  resolve: (approved: boolean) => void;
  timer: unknown;
}

export const CONFIRMATION_TIMEOUT_MS = 60_000;

export class ConfirmationBroker {
  private readonly entries = new Map<string, Entry>();
  private readonly timeoutMs: number;

  constructor(private readonly deps: ConfirmationBrokerDeps) {
    this.timeoutMs = deps.timeoutMs ?? CONFIRMATION_TIMEOUT_MS;
    if (!(this.timeoutMs > 0)) throw new Error('confirmation timeout must be positive');
  }

  /** Ask about one command; resolves true only on an accepted yes. */
  ask(binding: ConfirmationBinding, summary: string, reason: string): Promise<boolean> {
    // One question per pilot: a new one ends the old as a no.
    for (const entry of [...this.entries.values()]) {
      if (entry.pending.binding.pilotId === binding.pilotId) this.end(entry.pending.id, false, 'replaced');
    }
    const id = this.deps.newId();
    if (this.entries.has(id)) throw new Error('confirmation id reused');
    const askedAt = this.deps.now();
    const pending: PendingConfirmation = {
      id,
      binding: Object.freeze({ ...binding }),
      summary,
      reason,
      askedAt,
      expiresAt: askedAt + this.timeoutMs,
    };
    return new Promise<boolean>((resolve) => {
      const timer = this.deps.setTimer(() => this.end(id, false, 'timed_out'), this.timeoutMs);
      this.entries.set(id, { pending, resolve, timer });
      this.deps.notify({ pending });
    });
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
  portFor(state: () => CurrentState): ConfirmPort {
    return (command: PilotCommand, v: SafetyVerdict) => {
      const now = state();
      return this.ask(bindingFor(command, now), describeCommand(command), v.reason);
    };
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
