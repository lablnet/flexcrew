/**
 * Tells a chat's agent that work it left in the background has ended, by starting a turn with the
 * reports (core `services/agent/backgroundWork.ts` has the message and the rule). A chat that is
 * working hears at the end of its turn; the number of such turns in a row is capped until the user
 * writes again, so finished work can never keep a chat going by itself. The host's pieces are
 * injected, so this is tested without Electron.
 */
import { decideWake, type FinishedWork } from '@flexcrew/core/services/agent/backgroundWork.js';

/** The part of a chat's host the wake reads. */
export interface WakeHost {
  processing(): boolean;
}

export interface BackgroundWakeDeps<H extends WakeHost> {
  /** The live host of a chat, if it has one. */
  findHost(owner: string): H | undefined;
  /** Whether this host may start a turn now (the cap on working chats). */
  canStart(host: H): boolean;
  /** Start a turn with this message; resolves true when the turn was accepted. */
  send(host: H, text: string): Promise<boolean>;
  /** Nothing is left to tell this host now: a background host may be released. */
  settle(host: H): void;
  pending(owner: string): readonly FinishedWork[];
  take(owner: string): FinishedWork[];
  restore(owner: string, items: readonly FinishedWork[]): void;
  message(items: readonly FinishedWork[]): string;
}

export function createBackgroundWake<H extends WakeHost>(deps: BackgroundWakeDeps<H>) {
  /** Turns started for finished work since the user last wrote in each chat. */
  const wakes = new Map<string, number>();
  /** Chats whose wake turn is being started right now. */
  const starting = new Set<string>();

  /**
   * A chat's background work changed, or its turn ended: start a turn for what has finished when
   * the chat is free. A chat without a live host keeps its finished work until it next has one.
   */
  async function check(owner: string): Promise<void> {
    if (starting.has(owner)) return;
    const host = deps.findHost(owner);
    if (!host) return;
    const decision = decideWake({
      pending: deps.pending(owner).length,
      processing: host.processing(),
      wakesInARow: wakes.get(owner) ?? 0,
      canStart: deps.canStart(host),
    });
    if (decision === 'wait') return;
    if (decision !== 'wake') {
      deps.settle(host);
      return;
    }
    const items = deps.take(owner);
    wakes.set(owner, (wakes.get(owner) ?? 0) + 1);
    starting.add(owner);
    let accepted = false;
    try {
      accepted = await deps.send(host, deps.message(items));
    } catch {
      // A turn that could not start is handled like one that was refused.
    } finally {
      starting.delete(owner);
    }
    // The reports are not lost with a refused turn: they are told with the next one.
    if (!accepted) {
      deps.restore(owner, items);
      deps.settle(host);
    }
  }

  return {
    check: (owner: string): void => { void check(owner); },
    /** A wake turn is being started for this chat, so its host must be kept. */
    starting: (owner: string): boolean => starting.has(owner),
    /** The user stopped this chat: nothing starts by itself until they write again. */
    hold(owner: string): void { wakes.set(owner, Number.POSITIVE_INFINITY); },
    /** The user wrote in this chat: automatic turns may follow again. */
    userWrote(owner: string): void { wakes.delete(owner); },
    /** The chat was deleted. */
    forget(owner: string): void { wakes.delete(owner); },
  };
}
