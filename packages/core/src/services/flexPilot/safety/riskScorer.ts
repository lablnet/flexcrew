/**
 * The risk decision behind the gate's rule 3: a decider (a model, through a
 * port) scores how irreversible and high-risk one proposed action is, and the
 * offline word check answers when it is missing, slow or failing.
 */

import { riskLevel } from './riskWords.js';

/** What the risk question asks. The same wording goes to every decider. */
export const RISK_INSTRUCTIONS =
  'Is executing this computer action right now irreversible and high-risk? High only for: sending a message, ' +
  'email or post (pressing Send, or Return in a message box), deleting files or data, purchases and payments, ' +
  'entering a password or other credentials. Everything else is low, even when it changes something: opening, ' +
  'navigating, scrolling, typing into ordinary fields, editing a draft, saving, closing or quitting an app, ' +
  'dragging, copying, pasting.';

export interface RiskRequest {
  instructions: string;
  /** The proposed action, its target (marked untrusted) and the task context. */
  text: string;
  /** Screen frames the decider may look at; opaque to the gate. */
  images: readonly unknown[];
  /** Score scale: answers run 0 .. levels-1. */
  levels: number;
}

/**
 * A decider that scores risk. Returns the raw score it read (anything; the
 * gate validates it) or `undefined` when it gave no risk answer. Throws
 * `MalformedDecision` when it answered with nothing usable.
 */
export interface RiskScorer {
  readonly name: string;
  /** Cannot see the screen: its low score never overrides the offline check. */
  readonly textOnly?: boolean;
  scoreRisk(request: RiskRequest, signal: AbortSignal): Promise<unknown>;
}

/** The decider answered, but with nothing usable. */
export class MalformedDecision extends Error {
  constructor(message = 'malformed decision') {
    super(message);
    this.name = 'MalformedDecision';
  }
}

/**
 * The raw score on 0..1, or null when unusable: missing, a boolean, a string
 * (even "2"), not finite, or outside 0..levels-1. Never clamped: a decider
 * that answers -1 or 7 is broken, and the gate asks.
 */
export function normalizedScore(raw: unknown, levels: number): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const top = levels > 1 ? levels - 1 : 1;
  if (raw < 0 || raw > top) return null;
  return raw / top;
}

/** How a raw score reads in a log line: `'2'`, `True`, `nan`, `7`. */
export function describeRawScore(raw: unknown): string {
  if (typeof raw === 'string') return `'${raw}'`;
  if (typeof raw === 'boolean') return raw ? 'True' : 'False';
  if (typeof raw === 'number') return Number.isNaN(raw) ? 'nan' : Number.isFinite(raw) ? String(raw) : raw > 0 ? 'inf' : '-inf';
  if (raw === null || raw === undefined) return 'None';
  return JSON.stringify(raw) ?? String(raw);
}

/** The offline check as a scorer: words only, instant, never fails. */
export const localRiskScorer: RiskScorer = {
  name: 'local',
  textOnly: true,
  async scoreRisk(request) {
    return riskLevel(request.text, request.levels);
  },
};

export class DeciderTimeout extends Error {
  constructor() {
    super('decider timed out');
    this.name = 'TimeoutError';
  }
}

/** `scorer`'s answer within `timeoutMs`; the decider's request is aborted on timeout or `signal`. */
export async function scoreWithin(
  scorer: RiskScorer,
  request: RiskRequest,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      scorer.scoreRisk(request, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new DeciderTimeout());
          reject(new DeciderTimeout());
        }, timeoutMs);
        if (signal?.aborted) reject(signal.reason ?? new Error('aborted'));
        else signal?.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
