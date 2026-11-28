/**
 * What a planner may draw before any line reaches the overlay, and what the
 * overlay's events tell the planner afterwards.
 *
 * - `perTurn` drawings in one planner turn;
 * - `perWindow` in any `windowMs` (a stuck model cannot flood the screen);
 * - `maxKept` kept drawings at once (`clear` and `erase` free them);
 * - `answersPerTurn` answer cards in one turn.
 *
 * The overlay keeps its own limits too (shapes on screen, secure fields).
 */

import type { DrawArgs } from '../grammar/types.js';

export interface DrawBudgetLimits {
  perTurn: number;
  perWindow: number;
  windowMs: number;
  maxKept: number;
  answersPerTurn: number;
}

export const DEFAULT_DRAW_BUDGET: DrawBudgetLimits = {
  perTurn: 12,
  perWindow: 24,
  windowMs: 10_000,
  maxKept: 8,
  answersPerTurn: 2,
};

export class DrawBudget {
  private readonly limits: DrawBudgetLimits;
  private times: number[] = [];
  private turnCount = 0;
  private turnAnswers = 0;
  private readonly keptIds = new Set<string>();
  private keptAnonymous = 0;

  constructor(limits: Partial<DrawBudgetLimits> = {}) {
    this.limits = { ...DEFAULT_DRAW_BUDGET, ...limits };
    for (const [name, value] of Object.entries(this.limits)) {
      if (!Number.isFinite(value) || value < 0) throw new Error(`draw budget ${name} must be a non-negative number`);
    }
  }

  /** Named kept drawings (for tests and the overlay's own bookkeeping). */
  get kept(): ReadonlySet<string> {
    return this.keptIds;
  }

  get keptCount(): number {
    return this.keptIds.size + this.keptAnonymous;
  }

  newTurn(): void {
    this.turnCount = 0;
    this.turnAnswers = 0;
  }

  /** Null when the drawing may go out (and it is counted), else why not. `nowMs` is monotonic. */
  check(args: DrawArgs, nowMs: number): string | null {
    const { shape } = args;
    if (shape === 'clear') {
      this.cleared();
      return null;
    }
    if (shape === 'erase') {
      if (args.id !== undefined) this.keptIds.delete(args.id);
      return null;
    }
    const { perTurn, perWindow, windowMs, maxKept, answersPerTurn } = this.limits;
    this.times = this.times.filter((t) => nowMs - t < windowMs);
    if (this.turnCount >= perTurn) return `too many drawings this turn (at most ${perTurn}); clear or erase first`;
    if (this.times.length >= perWindow) return `drawing too fast (at most ${perWindow} in ${Math.round(windowMs / 1000)} s)`;
    if (shape === 'answer' && this.turnAnswers >= answersPerTurn) return `at most ${answersPerTurn} answer cards per turn`;
    if (args.keep) {
      const name = args.id;
      if ((name === undefined || !this.keptIds.has(name)) && this.keptCount >= maxKept) {
        return `at most ${maxKept} kept drawings; erase or clear first`;
      }
      if (name !== undefined) this.keptIds.add(name);
      else this.keptAnonymous++;
    } else if (args.id !== undefined) {
      this.keptIds.delete(args.id); // redrawn without keep: it fades now
    }
    this.turnCount++;
    if (shape === 'answer') this.turnAnswers++;
    this.times.push(nowMs);
    return null;
  }

  /** The user wiped the drawings: nothing is kept any more. */
  cleared(): void {
    this.keptIds.clear();
    this.keptAnonymous = 0;
  }

  /** A kept drawing counted by `check` never stayed on screen (refused later): free its slot. */
  release(args: DrawArgs): void {
    if (!args.keep || args.shape === 'clear' || args.shape === 'erase') return;
    if (args.id !== undefined) this.keptIds.delete(args.id);
    else if (this.keptAnonymous > 0) this.keptAnonymous--;
  }

  /** The user dismissed drawings: named ones free their slots; an unnamed one frees one unnamed slot. */
  dismissed(ids: readonly string[]): void {
    if (ids.length > 0) for (const id of ids) this.keptIds.delete(id);
    else if (this.keptAnonymous > 0) this.keptAnonymous--;
  }
}

/** What the overlay reports back about drawings. */
export const DRAW_EVENT_KINDS = ['cleared', 'dismissed', 'moved', 'paused', 'resumed'] as const;
export type DrawEventKind = (typeof DRAW_EVENT_KINDS)[number];

/** One planner feedback line for an overlay event. `ids` come from the overlay and are re-checked. */
export function drawFeedbackLine(kind: DrawEventKind, ids: readonly string[] = [], by: 'user' | 'client' = 'user'): string {
  const safe = ids.filter((id) => /^[A-Za-z0-9_-]{1,24}$/.test(id));
  const names = safe.map((id) => `@${id}`).join(', ') || 'a drawing';
  switch (kind) {
    case 'cleared':
      return by === 'user' ? 'The user cleared your drawings. Do not draw them again unless asked.' : 'Your drawings were cleared.';
    case 'dismissed':
      return by === 'client' ? `The client removed ${names}.` : `The user dismissed ${names}. Do not draw it again unless asked.`;
    case 'moved':
      return `${names} moved with its window or element: the screen changed, look again before clicking.`;
    case 'paused':
      return 'The user paused drawing: draw lines are not shown until they turn it back on. Answer with say.';
    case 'resumed':
      return 'Drawing is back on.';
    default:
      return 'drawing event';
  }
}
