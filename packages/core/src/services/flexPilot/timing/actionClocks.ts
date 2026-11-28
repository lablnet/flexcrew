/**
 * The six per-action clocks, so latency work targets the real bottleneck.
 *
 *   observation   frame captured -> planner request sent (age of the newest
 *                 frame the model sees, encode time included)
 *   transport     request sent -> response headers received
 *   inference     response headers -> first character of this command's line
 *                 (for a turn's first command, time to first token)
 *   dispatch      line complete -> OS event posted (or mapped, in dry-run);
 *                 includes the safety rules and any confirmation
 *   app_response  event posted -> first changed frame after it
 *   feedback      that changed frame -> next planner request that includes it
 *
 * `line` (first character -> newline) shows how long the model took to write
 * the command, and `total` is frame -> dispatch.
 *
 * Timings are content-free by design: a record holds the verb, positions and
 * an outcome code, never the command line, typed text, screen content or
 * element names. They stay in a bounded in-memory log.
 */

import { summarizeLatency, type LatencySummary } from '../../../utils/stats/latency.js';
import type { PilotVerb } from '../grammar/types.js';

export const PILOT_CLOCKS = ['observation', 'transport', 'inference', 'dispatch', 'app_response', 'feedback'] as const;
export type PilotClock = (typeof PILOT_CLOCKS)[number];
export type DerivedClock = PilotClock | 'line' | 'total';

const DERIVED_CLOCKS: readonly DerivedClock[] = [...PILOT_CLOCKS, 'line', 'total'];

/** Monotonic milliseconds since the session started. */
export interface SessionClock {
  now(): number;
}

/** A session clock over any monotonic millisecond source (injected for tests). */
export function createSessionClock(monotonicMs: () => number = () => performance.now()): SessionClock {
  const start = monotonicMs();
  return { now: () => monotonicMs() - start };
}

/** Session-clock marks (ms) for one command. A missing mark leaves its clocks empty. */
export interface ActionMarks {
  frameAt?: number;
  requestAt?: number;
  headersAt?: number;
  lineStartAt?: number;
  lineDoneAt?: number;
  dispatchedAt?: number;
  appResponseAt?: number;
  feedbackAt?: number;
}

/** What became of a command. */
export type ActionOutcome = 'dispatched' | 'shown' | 'refused' | 'denied' | 'failed' | 'uncertain' | 'stopped';

export interface ActionTiming {
  turn: number;
  index: number;
  verb: PilotVerb;
  outcome?: ActionOutcome;
  marks: ActionMarks;
}

export type ActionClocks = Record<DerivedClock, number | null>;

/** Milliseconds from `a` to `b`, to 0.1 ms; null when either mark is missing. */
function span(a: number | undefined, b: number | undefined): number | null {
  if (a === undefined || b === undefined) return null;
  return Math.round((b - a) * 10) / 10;
}

/** Durations of one action. Without response headers, inference counts from the request. */
export function actionClocks(marks: ActionMarks): ActionClocks {
  const headers = marks.headersAt ?? marks.requestAt;
  return {
    observation: span(marks.frameAt, marks.requestAt),
    transport: span(marks.requestAt, marks.headersAt),
    inference: span(headers, marks.lineStartAt),
    dispatch: span(marks.lineDoneAt, marks.dispatchedAt),
    app_response: span(marks.dispatchedAt, marks.appResponseAt),
    feedback: span(marks.appResponseAt, marks.feedbackAt),
    line: span(marks.lineStartAt, marks.lineDoneAt),
    total: span(marks.frameAt, marks.dispatchedAt),
  };
}

const SHORT_NAMES: Readonly<Record<DerivedClock, string>> = {
  observation: 'obs',
  transport: 'net',
  inference: 'inf',
  line: 'line',
  dispatch: 'disp',
  app_response: 'app',
  feedback: 'fb',
  total: 'total',
};
const FORMAT_ORDER: readonly DerivedClock[] = ['observation', 'transport', 'inference', 'line', 'dispatch', 'app_response', 'feedback', 'total'];

/** One line for logs: `obs=12 net=40 inf=310 line=5 disp=2 app=- fb=- total=369 ms`. */
export function formatClocks(clocks: ActionClocks): string {
  const parts = FORMAT_ORDER.map((name) => {
    const value = clocks[name];
    return `${SHORT_NAMES[name]}=${value === null ? '-' : Math.round(value)}`;
  });
  return `${parts.join(' ')} ms`;
}

/** Bounded, content-free log of action timings for one session. */
export class TimingLog {
  private readonly items: ActionTiming[] = [];

  constructor(private readonly limit = 500) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('TimingLog limit must be a positive integer');
  }

  /** Keep a copy of `timing`; the oldest record goes when the log is full. */
  record(timing: ActionTiming): void {
    this.items.push({ ...timing, marks: { ...timing.marks } });
    if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit);
  }

  entries(): readonly ActionTiming[] {
    return this.items.map((item) => ({ ...item, marks: { ...item.marks } }));
  }

  /** p50/p95/max per clock over the records that have it. Failed runs stay in. */
  summary(): Record<DerivedClock, LatencySummary> {
    const values = Object.fromEntries(DERIVED_CLOCKS.map((name) => [name, [] as number[]])) as Record<DerivedClock, number[]>;
    for (const item of this.items) {
      const clocks = actionClocks(item.marks);
      for (const name of DERIVED_CLOCKS) {
        const value = clocks[name];
        if (value !== null) values[name].push(value);
      }
    }
    return Object.fromEntries(DERIVED_CLOCKS.map((name) => [name, summarizeLatency(values[name])])) as Record<DerivedClock, LatencySummary>;
  }

  /** How many records ended with each outcome. */
  outcomes(): Partial<Record<ActionOutcome, number>> {
    const counts: Partial<Record<ActionOutcome, number>> = {};
    for (const item of this.items) {
      if (item.outcome) counts[item.outcome] = (counts[item.outcome] ?? 0) + 1;
    }
    return counts;
  }
}
